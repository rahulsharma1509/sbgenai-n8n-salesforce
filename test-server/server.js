const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const ROOT = __dirname;
const MANIFEST_PATH = path.join(ROOT, 'fixtures', 'manifest.json');
let runtimeEnvCache = null;

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function toAbsolutePath(relativePath) {
  return path.join(ROOT, relativePath);
}

function loadManifest() {
  return loadJson(MANIFEST_PATH);
}

function parseDotEnv(text) {
  const parsed = {};

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const match = rawLine.match(/^\s*([A-Za-z_][A-Za-z0-9_-]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;

    const key = match[1];
    let value = match[2] ?? '';

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    parsed[key] = value;
  }

  return parsed;
}

function collectDotEnvPaths(startDir) {
  const paths = [];
  let currentDir = path.resolve(startDir);

  while (true) {
    const candidate = path.join(currentDir, '.env');
    if (fs.existsSync(candidate)) {
      paths.push(candidate);
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) break;
    currentDir = parentDir;
  }

  return paths;
}

function getRuntimeEnv() {
  if (runtimeEnvCache) {
    return runtimeEnvCache;
  }

  const discoveredEnv = {};
  const envPaths = [
    ...collectDotEnvPaths(process.cwd()),
    ...collectDotEnvPaths(ROOT),
  ];
  const uniqueEnvPaths = [...new Set(envPaths)];

  for (const envPath of uniqueEnvPaths.reverse()) {
    const contents = fs.readFileSync(envPath, 'utf8');
    Object.assign(discoveredEnv, parseDotEnv(contents));
  }

  runtimeEnvCache = {
    ...discoveredEnv,
    ...process.env,
  };

  return runtimeEnvCache;
}

function getTimeoutMs() {
  const runtimeEnv = getRuntimeEnv();
  return Number(runtimeEnv.MOCK_TICKET_TIMEOUT_MS || 30000);
}

function loadSchemas(manifest) {
  const schemas = {};
  for (const schema of manifest.schemas) {
    schemas[schema.id] = {
      ...schema,
      file_path: toAbsolutePath(schema.file),
      json: loadJson(toAbsolutePath(schema.file)),
    };
  }
  return schemas;
}

function loadFixtures(manifest, schemas) {
  return manifest.fixtures.map((fixture) => ({
    ...fixture,
    body_path: toAbsolutePath(fixture.body_file),
    body: loadJson(toAbsolutePath(fixture.body_file)),
    schema: schemas[fixture.schema_id] || null,
  }));
}

function sanitizeTargetId(targetId) {
  return String(targetId).trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

function getManifestTargets(manifest) {
  if (manifest.targets && typeof manifest.targets === 'object' && !Array.isArray(manifest.targets)) {
    return manifest.targets;
  }

  if (manifest.target_url) {
    return { mock: manifest.target_url };
  }

  return {};
}

function getDefaultTargetId(manifest) {
  const runtimeEnv = getRuntimeEnv();
  const targets = getManifestTargets(manifest);
  const firstTargetId = Object.keys(targets)[0] || 'mock';
  return runtimeEnv.MOCK_TICKET_DEFAULT_TARGET || manifest.default_target || firstTargetId;
}

function getTargetUrl(manifest, targetId) {
  const runtimeEnv = getRuntimeEnv();
  const manifestTargets = getManifestTargets(manifest);
  const manifestTargetUrl = manifestTargets[targetId];

  if (!manifestTargetUrl) {
    return null;
  }

  const overrideKey = `${sanitizeTargetId(targetId)}_CREATE_TICKET_URL`;
  return runtimeEnv[overrideKey] || manifestTargetUrl;
}

function resolveTarget(manifest, requestedTargetId) {
  const targetId = requestedTargetId || getDefaultTargetId(manifest);
  const targetUrl = getTargetUrl(manifest, targetId);

  if (!targetUrl) {
    const availableTargets = Object.keys(getManifestTargets(manifest));
    throw new Error(`Unknown target: ${targetId}. Available targets: ${availableTargets.join(', ')}`);
  }

  return {
    target_id: targetId,
    target_url: targetUrl,
  };
}

function listTargets(manifest) {
  const defaultTargetId = getDefaultTargetId(manifest);
  return Object.keys(getManifestTargets(manifest)).map((targetId) => ({
    id: targetId,
    url: getTargetUrl(manifest, targetId),
    is_default: targetId === defaultTargetId,
  }));
}

function buildRequestHeaders() {
  const runtimeEnv = getRuntimeEnv();
  const headers = {
    'content-type': 'application/json',
  };
  const sessionToken =
    runtimeEnv.MOCK_CREATE_TICKET_SESSION_TOKEN ||
    runtimeEnv.SENDBIRD_SESSION_TOKEN ||
    runtimeEnv.X_SENDBIRD_SESSION_TOKEN ||
    runtimeEnv['x-sendbird-session-token'] ||
    runtimeEnv['X-SENDBIRD-SESSION-TOKEN'] ||
    null;

  if (runtimeEnv.MOCK_CREATE_TICKET_BEARER_TOKEN) {
    headers.Authorization = `Bearer ${runtimeEnv.MOCK_CREATE_TICKET_BEARER_TOKEN}`;
  }

  if (sessionToken) {
    headers['x-sendbird-session-token'] = sessionToken;
  }

  if (runtimeEnv.MOCK_CREATE_TICKET_AUTH_HEADER_NAME && runtimeEnv.MOCK_CREATE_TICKET_AUTH_HEADER_VALUE) {
    headers[runtimeEnv.MOCK_CREATE_TICKET_AUTH_HEADER_NAME] = runtimeEnv.MOCK_CREATE_TICKET_AUTH_HEADER_VALUE;
  }

  if (runtimeEnv.MOCK_CREATE_TICKET_HEADERS_JSON) {
    try {
      const extraHeaders = JSON.parse(runtimeEnv.MOCK_CREATE_TICKET_HEADERS_JSON);
      if (extraHeaders && typeof extraHeaders === 'object' && !Array.isArray(extraHeaders)) {
        Object.assign(headers, extraHeaders);
      }
    } catch (error) {
      throw new Error(`Invalid MOCK_CREATE_TICKET_HEADERS_JSON: ${error.message}`);
    }
  }

  return headers;
}

function summarizeFixture(fixture) {
  return {
    id: fixture.id,
    group: fixture.group,
    label: fixture.label,
    description: fixture.description,
    schema_id: fixture.schema_id,
    body_file: fixture.body_file,
    body_url: `/fixtures/${fixture.id}/body`,
    schema_url: `/schemas/${fixture.schema_id}`,
    run_url: `/run/${fixture.id}`,
    expected: fixture.expected,
  };
}

function extractKeys(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') return item.key;
      return null;
    })
    .filter(Boolean);
}

function assertContainsAll(actualKeys, expectedKeys, label, failures) {
  const actualSet = new Set(actualKeys);
  const missing = expectedKeys.filter((key) => !actualSet.has(key));
  if (missing.length > 0) {
    failures.push({
      assertion: label,
      message: `Missing expected keys: ${missing.join(', ')}`,
      expected: expectedKeys,
      actual: actualKeys,
    });
  }
}

function evaluateSalesforceCreateResponse(actual, expected) {
  const failures = [];

  if (!actual || typeof actual !== 'object') {
    failures.push({
      assertion: 'response_json',
      message: 'Response body is not a JSON object',
      expected: 'object',
      actual: actual,
    });
    return { pass: false, failures };
  }

  if (Object.prototype.hasOwnProperty.call(expected, 'success') && actual.success !== expected.success) {
    failures.push({
      assertion: 'success',
      message: `Expected success=${expected.success} but received ${actual.success}`,
      expected: expected.success,
      actual: actual.success,
    });
  }

  if (expected.id_required) {
    const hasId = typeof actual.id === 'string' && actual.id.trim().length > 0;
    if (!hasId) {
      failures.push({
        assertion: 'id',
        message: 'Expected a Salesforce record id in the response',
        expected: 'non-empty string',
        actual: actual.id,
      });
    }
  }

  if (expected.errors_empty) {
    const hasEmptyErrors = Array.isArray(actual.errors) && actual.errors.length === 0;
    if (!hasEmptyErrors) {
      failures.push({
        assertion: 'errors',
        message: 'Expected an empty errors array in the Salesforce response',
        expected: [],
        actual: actual.errors,
      });
    }
  }

  return {
    pass: failures.length === 0,
    failures,
  };
}

function evaluateResponseBody(actual, expected) {
  if (expected.response_contract === 'salesforce_create_success') {
    return evaluateSalesforceCreateResponse(actual, expected);
  }

  const failures = [];

  if (!actual || typeof actual !== 'object') {
    failures.push({
      assertion: 'response_json',
      message: 'Response body is not a JSON object',
      expected: 'object',
      actual: actual,
    });
    return { pass: false, failures };
  }

  if (Object.prototype.hasOwnProperty.call(expected, 'success') && actual.success !== expected.success) {
    failures.push({
      assertion: 'success',
      message: `Expected success=${expected.success} but received ${actual.success}`,
      expected: expected.success,
      actual: actual.success,
    });
  }

  if (expected.status && actual.status !== expected.status) {
    failures.push({
      assertion: 'status',
      message: `Expected status=${expected.status} but received ${actual.status}`,
      expected: expected.status,
      actual: actual.status,
    });
  }

  if (expected.case_type && actual.case_type !== expected.case_type) {
    failures.push({
      assertion: 'case_type',
      message: `Expected case_type=${expected.case_type} but received ${actual.case_type}`,
      expected: expected.case_type,
      actual: actual.case_type,
    });
  }

  if (expected.forbidden_field_keys) {
    assertContainsAll(
      extractKeys(actual.forbidden_fields),
      expected.forbidden_field_keys,
      'forbidden_fields',
      failures
    );
  }

  if (expected.invalid_value_keys) {
    assertContainsAll(
      extractKeys(actual.invalid_values),
      expected.invalid_value_keys,
      'invalid_values',
      failures
    );
  }

  if (expected.missing_required_keys) {
    assertContainsAll(
      extractKeys(actual.missing_required),
      expected.missing_required_keys,
      'missing_required',
      failures
    );
  }

  return {
    pass: failures.length === 0,
    failures,
  };
}

async function invokeTarget(targetUrl, payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), getTimeoutMs());
  const startedAt = Date.now();

  try {
    const headers = buildRequestHeaders();
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const durationMs = Date.now() - startedAt;
    const rawText = await response.text();

    let json = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch (_error) {
      json = null;
    }

    return {
      ok: response.ok,
      http_status: response.status,
      duration_ms: durationMs,
      raw_text: rawText,
      json,
      request_headers: Object.keys(headers).reduce((acc, key) => {
        const lowerKey = key.toLowerCase();
        const shouldRedact =
          lowerKey.includes('authorization') ||
          lowerKey.includes('session-token') ||
          lowerKey.includes('api-key');
        acc[key] = shouldRedact ? '[redacted]' : headers[key];
        return acc;
      }, {}),
    };
  } finally {
    clearTimeout(timeout);
  }
}

function buildState() {
  const manifest = loadManifest();
  const schemas = loadSchemas(manifest);
  const fixtures = loadFixtures(manifest, schemas);
  return { manifest, schemas, fixtures };
}

function getFixtureById(fixtures, id) {
  return fixtures.find((fixture) => fixture.id === id) || null;
}

function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    const state = buildState();
    res.json({
      name: 'mock-create-ticket-test-server',
      default_target: getDefaultTargetId(state.manifest),
      targets: listTargets(state.manifest),
      fixture_count: state.fixtures.length,
      schema_count: Object.keys(state.schemas).length,
      endpoints: {
        health: '/health',
        targets: '/targets',
        fixtures: '/fixtures',
        fixture_detail: '/fixtures/:id',
        fixture_body: '/fixtures/:id/body',
        schemas: '/schemas',
        schema_detail: '/schemas/:id',
        run_one: '/run/:id?target=live',
        run_all: '/run-all'
      }
    });
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/targets', (_req, res) => {
    const state = buildState();
    res.json({
      default_target: getDefaultTargetId(state.manifest),
      targets: listTargets(state.manifest),
    });
  });

  app.get('/fixtures', (req, res) => {
    const state = buildState();
    const group = req.query.group;
    const fixtures = group
      ? state.fixtures.filter((fixture) => fixture.group === group)
      : state.fixtures;

    res.json({
      default_target: getDefaultTargetId(state.manifest),
      targets: listTargets(state.manifest),
      fixtures: fixtures.map(summarizeFixture),
    });
  });

  app.get('/fixtures/:id', (req, res) => {
    const state = buildState();
    const fixture = getFixtureById(state.fixtures, req.params.id);

    if (!fixture) {
      return res.status(404).json({ error: `Unknown fixture: ${req.params.id}` });
    }

    return res.json({
      ...summarizeFixture(fixture),
      request_body: fixture.body,
      schema: fixture.schema
        ? {
            id: fixture.schema.id,
            label: fixture.schema.label,
            file: fixture.schema.file,
            url: `/schemas/${fixture.schema.id}`,
          }
        : null,
    });
  });

  app.get('/fixtures/:id/body', (req, res) => {
    const state = buildState();
    const fixture = getFixtureById(state.fixtures, req.params.id);

    if (!fixture) {
      return res.status(404).json({ error: `Unknown fixture: ${req.params.id}` });
    }

    return res.json(fixture.body);
  });

  app.get('/schemas', (_req, res) => {
    const state = buildState();
    res.json({
      schemas: Object.values(state.schemas).map((schema) => ({
        id: schema.id,
        label: schema.label,
        file: schema.file,
        url: `/schemas/${schema.id}`,
      })),
    });
  });

  app.get('/schemas/:id', (req, res) => {
    const state = buildState();
    const schema = state.schemas[req.params.id];

    if (!schema) {
      return res.status(404).json({ error: `Unknown schema: ${req.params.id}` });
    }

    return res.json(schema.json);
  });

  app.post('/run/:id', async (req, res) => {
    const state = buildState();
    const fixture = getFixtureById(state.fixtures, req.params.id);

    if (!fixture) {
      return res.status(404).json({ error: `Unknown fixture: ${req.params.id}` });
    }

    let target;
    try {
      const requestedTarget = typeof req.query.target === 'string' ? req.query.target : null;
      target = resolveTarget(state.manifest, requestedTarget);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    try {
      const invocation = await invokeTarget(target.target_url, fixture.body);
      const evaluation = evaluateResponseBody(invocation.json, fixture.expected);

      return res.json({
        fixture: summarizeFixture(fixture),
        target_id: target.target_id,
        target_url: target.target_url,
        request_body: fixture.body,
        response: invocation,
        assertions: evaluation,
      });
    } catch (error) {
      return res.status(502).json({
        fixture: summarizeFixture(fixture),
        target_id: target.target_id,
        target_url: target.target_url,
        error: {
          message: error.message,
          name: error.name,
        },
      });
    }
  });

  app.post('/run-all', async (req, res) => {
    const state = buildState();
    const requestedIds = Array.isArray(req.body?.ids) ? req.body.ids : null;
    const requestedGroup = typeof req.body?.group === 'string' ? req.body.group : null;
    const requestedTarget = typeof req.body?.target === 'string'
      ? req.body.target
      : typeof req.query.target === 'string'
        ? req.query.target
        : null;
    const requestedTargets = Array.isArray(req.body?.targets)
      ? req.body.targets.filter((targetId) => typeof targetId === 'string' && targetId.trim().length > 0)
      : null;

    let fixtures = state.fixtures;
    if (requestedIds) {
      const idSet = new Set(requestedIds);
      fixtures = fixtures.filter((fixture) => idSet.has(fixture.id));
    } else if (requestedGroup) {
      fixtures = fixtures.filter((fixture) => fixture.group === requestedGroup);
    }

    let targetsToRun;
    try {
      if (requestedTargets && requestedTargets.length > 0) {
        targetsToRun = requestedTargets.map((targetId) => resolveTarget(state.manifest, targetId));
      } else {
        targetsToRun = [resolveTarget(state.manifest, requestedTarget)];
      }
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const results = [];

    for (const target of targetsToRun) {
      for (const fixture of fixtures) {
        try {
          const invocation = await invokeTarget(target.target_url, fixture.body);
          const evaluation = evaluateResponseBody(invocation.json, fixture.expected);

          results.push({
            target_id: target.target_id,
            target_url: target.target_url,
            fixture: summarizeFixture(fixture),
            response: invocation,
            assertions: evaluation,
          });
        } catch (error) {
          results.push({
            target_id: target.target_id,
            target_url: target.target_url,
            fixture: summarizeFixture(fixture),
            error: {
              message: error.message,
              name: error.name,
            },
          });
        }
      }
    }

    const passCount = results.filter((result) => result.assertions?.pass === true).length;
    const failCount = results.length - passCount;

    return res.json({
      default_target: getDefaultTargetId(state.manifest),
      targets_requested: targetsToRun.map((target) => target.target_id),
      total: results.length,
      pass_count: passCount,
      fail_count: failCount,
      results,
    });
  });

  return app;
}

function startServer(port = Number(getRuntimeEnv().MOCK_TICKET_TEST_PORT || getRuntimeEnv().PORT || 3077)) {
  const app = createApp();
  const server = app.listen(port, () => {
    const address = server.address();
    const actualPort = typeof address === 'object' && address ? address.port : port;
    console.log(`mock-create-ticket test server listening on http://localhost:${actualPort}`);
  });
  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  ROOT,
  buildState,
  createApp,
  startServer,
  evaluateResponseBody,
  invokeTarget,
};
