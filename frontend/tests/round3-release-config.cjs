const assert=require('node:assert/strict');
const {validateHostedEnv}=require('../scripts/check-release-env.cjs');
const good={NEXT_PUBLIC_API_BASE_URL:'https://api.example.com',NEXT_PUBLIC_USE_MOCK_FALLBACK:'false'};
assert.deepEqual(validateHostedEnv(good),[]);
for(const url of ['', 'http://api.example.com','https://localhost','https://127.0.0.1','https://api.railway.internal','https://user:pass@api.example.com','https://api.example.com/api','https://api.example.com?key=x','https://api.example.com/#key']) {
  assert(validateHostedEnv({...good,NEXT_PUBLIC_API_BASE_URL:url}).length, 'Unsafe URL accepted');
}
assert.deepEqual(validateHostedEnv({...good,NEXT_PUBLIC_API_BASE_URL:'https://api.example.com/'}),[]);
for(const fallback of [undefined,'true','False',''])assert(validateHostedEnv({...good,NEXT_PUBLIC_USE_MOCK_FALLBACK:fallback}).length);
assert(validateHostedEnv({...good,NEXT_PUBLIC_GEMINI_API_KEY:'synthetic'}).length);
assert(validateHostedEnv({...good,NEXT_PUBLIC_SERVICE_TOKEN:'synthetic'}).length);
const config=require('../vercel.json'),pkg=require('../package.json'),lock=require('../package-lock.json');
assert.equal(pkg.engines.node,'24.x');assert.equal(lock.packages[''].engines.node,'24.x');
assert.equal(config.buildCommand,'npm run release:check && npm run build');
assert.equal(config.installCommand,'npm ci --include=dev');
console.log('PASS hosted frontend environment, secret exposure guard, build commands and Node runtime.');
