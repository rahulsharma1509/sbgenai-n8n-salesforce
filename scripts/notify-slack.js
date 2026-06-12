#!/usr/bin/env node
'use strict';

// Reads the JSON output of POST /run-all from stdin and posts a formatted
// Slack message to SLACK_WEBHOOK_URL.
//
// Usage:
//   cat /tmp/run-all.json | node scripts/notify-slack.js --mode=failure
//   cat /tmp/run-all.json | node scripts/notify-slack.js --mode=success

const mode = process.argv.includes('--mode=success') ? 'success' : 'failure';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function totalDurationMs(results) {
  return (results ?? []).reduce((sum, r) => sum + (r.response?.duration_ms ?? 0), 0);
}

function formatFailureDetail(result) {
  const { fixture, assertions, response, error } = result;
  const lines = [`*[${fixture.id}] ${fixture.label}*  —  _${fixture.description ?? ''}_`];

  if (error) {
    lines.push(`  Network error: ${error.message} (${error.name})`);
    return lines.join('\n');
  }

  if (response) {
    lines.push(`  HTTP ${response.http_status}  |  ${response.duration_ms}ms`);
  }

  for (const failure of (assertions?.failures ?? [])) {
    lines.push(`  • *${failure.assertion}*: ${failure.message}`);
    if (failure.expected !== undefined) {
      lines.push(`    Expected: \`${JSON.stringify(failure.expected)}\``);
    }
    if (failure.actual !== undefined) {
      lines.push(`    Got:      \`${JSON.stringify(failure.actual)}\``);
    }
  }

  return lines.join('\n');
}

function buildSuccessPayload(data) {
  const { total, results, targets_requested } = data;
  const target = (targets_requested ?? []).join(', ') || 'unknown';
  const duration = totalDurationMs(results);

  return {
    text: `✅ Contact Us AI Agent — all ${total} health checks passed (target: ${target}, ${duration}ms total)`,
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `✅ *Contact Us AI Agent — All health checks passed*\n${total} fixtures passed against \`${target}\` in ${duration}ms`,
        },
      },
    ],
  };
}

function buildFailurePayload(data) {
  const { total, fail_count, pass_count, results, targets_requested } = data;
  const target = (targets_requested ?? []).join(', ') || 'unknown';
  const failedResults = (results ?? []).filter(r => r.assertions?.pass !== true);

  const detailBlocks = failedResults.map(result => ({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: formatFailureDetail(result),
    },
  }));

  return {
    text: `🚨 Contact Us AI Agent health check: ${fail_count}/${total} fixtures failed (target: ${target})`,
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: '🚨 Contact Us AI Agent — Health Check Failed',
          emoji: true,
        },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${fail_count} of ${total} fixture${fail_count !== 1 ? 's' : ''} failed* against target \`${target}\`  (${pass_count} passed)`,
        },
      },
      { type: 'divider' },
      ...detailBlocks,
    ],
  };
}

async function main() {
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error(
      'Error: SLACK_WEBHOOK_URL is not set.\n' +
      'Add it as a GitHub Actions secret named SLACK_WEBHOOK_URL.'
    );
    process.exit(1);
  }

  const raw = await readStdin();
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error('Failed to parse /run-all response as JSON:', err.message);
    process.exit(1);
  }

  const payload = mode === 'success'
    ? buildSuccessPayload(data)
    : buildFailurePayload(data);

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = await response.text();
    console.error(`Slack returned HTTP ${response.status}: ${body}`);
    process.exit(1);
  }

  console.log(`Slack notification sent (mode: ${mode}).`);
}

main().catch(err => {
  console.error('Unexpected error in notify-slack.js:', err.message);
  process.exit(1);
});
