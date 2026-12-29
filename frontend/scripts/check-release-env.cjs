// Fail hosted builds early if wiring is unsafe or incomplete. No network access.
const net = require('node:net');

function validateHostedEnv(env) {
  const issues = [];
  const raw = env.NEXT_PUBLIC_API_BASE_URL;
  let valid = false;
  try {
    const parsed = new URL(raw || '');
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    valid = parsed.protocol === 'https:' && !parsed.username && !parsed.password
      && parsed.pathname === '/' && !parsed.search && !parsed.hash
      && host.includes('.') && !net.isIP(host)
      && !/(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(host);
  } catch {}
  if (!valid) issues.push('NEXT_PUBLIC_API_BASE_URL must be an HTTPS public backend origin (no path, credentials, query or local address).');
  if (env.NEXT_PUBLIC_USE_MOCK_FALLBACK !== 'false') issues.push('NEXT_PUBLIC_USE_MOCK_FALLBACK must explicitly be false.');
  if (Object.keys(env).some(k => k.startsWith('NEXT_PUBLIC_') && /(?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY)/i.test(k))) {
    issues.push('Remove secret-like NEXT_PUBLIC_ variables; browser-exposed configuration must not contain credentials.');
  }
  return issues;
}
if (require.main === module) {
  const issues = validateHostedEnv(process.env);
  if (issues.length) {
    console.error('Hosted frontend configuration blocked:\n- ' + issues.join('\n- '));
    process.exitCode = 1;
  } else console.log('Hosted frontend configuration passed (no remote calls).');
}
module.exports = { validateHostedEnv };
