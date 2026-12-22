// Run after npm run build, with Chrome and playwright-core installed.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = 'http://localhost:5191';
const logs = [];
let writes = 0;
const report = {
  id:'case-id',case_id:'TKL-OPEN',title:'Waste by the gate',ward:'Ward 5',category:'Garbage Accumulation',
  department:'sanitation',severity:'medium',latitude:18.6051,longitude:84.233,status:'reported',
  location_name:'Market',upvotes:2,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),
  is_public:true,is_demonstration:true,reported_by:'owner'
};
async function login(browser,id) {
  const page = await browser.newPage({viewport:{width:1366,height:790}});
  page.setDefaultTimeout(10000);
  page.on('pageerror',err=>console.error(err.message));
  await page.route('http://localhost:5191/**', route => {
    const path = new URL(route.request().url()).pathname;
    return path.startsWith('/assets/') ? route.fulfill({path:'dist'+path})
      : route.fulfill({path:'dist/index.html',contentType:'text/html'});
  });
  await page.route('**/*tile*/**',route=>route.abort());
  const user = {id,email:'demo@example.invalid',aud:'authenticated',user_metadata:{},app_metadata:{}};
  await page.routeWebSocket('**/*', () => {});
  await page.route('**/auth/v1/**', route=>route.fulfill({json:{
    access_token:'mock',refresh_token:'mock-refresh',expires_in:3600,token_type:'bearer',user
  }}));
  await page.route('**/rest/v1/**',async route=>{
    const req = route.request();
    const table = new URL(req.url()).pathname.split('/').pop();
    if (req.method()==='GET') {
      const data={reports:[report],profiles:{id,full_name:'Resident',role:'citizen'},activity_log:logs};
      return route.fulfill({json:data[table]||[]});
    }
    assert.equal(table,'activity_log');
    const row=req.postDataJSON();
    assert.equal(row.actor_id,id);
    assert.equal(row.report_id,report.id);
    assert.equal(row.action,'Citizen supported report');
    writes++;
    if (logs.some(x=>x.actor_id===id)) return route.fulfill({status:409,json:{code:'23505'}});
    logs.push({...row,id:String(writes),created_at:new Date().toISOString()});
    await new Promise(resolve=>setTimeout(resolve,150));
    return route.fulfill({status:201,json:{}});
  });
  await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
  await page.fill('#email',user.email);
  await page.fill('#password','test-only');
  await page.locator('button[type=submit]').click();
  await page.waitForURL(base+'/');
  await page.locator('.feed-row').first().waitFor();
  return page;
}
async function check(browser) {
  const first = await login(browser,'one');
  const stale = await login(browser,'one');
  for(const p of [first,stale]) await p.locator('.feed-row').first().click();
  const support = p => p.getByRole('button',{name:/Support this report/}).first();
  const supported = async (p,count) => {
    const button=p.getByRole('button',{name:'Supported ('+count+')',exact:true}).first();
    await button.waitFor();
    assert(await button.isDisabled());
  };
  await support(first).evaluate(button => {button.click(); button.click(); button.click();});
  await supported(first,3);
  assert.equal(writes,1);
  await support(stale).click();
  await supported(stale,3);
  assert.equal(logs.length,1);
  await first.reload({waitUntil:'domcontentloaded'});
  await first.locator('.feed-row').first().click();
  await supported(first,3);
  console.log('Rapid clicks, duplicate conflict and reload passed');
  await first.close(); await stale.close();
  const second=await login(browser,'two');
  await second.locator('.feed-actions button').first().click();
  await second.getByPlaceholder('e.g. Garbage pile near Market Yard gate').fill('More waste');
  await second.getByRole('button',{name:'Submit report'}).click();
  await second.getByRole('button',{name:'Support (3)',exact:true}).click();
  await supported(second,4);
  assert.equal(logs.length,2);
  await second.close();
  const owner=await login(browser,'owner');
  await owner.locator('.feed-row').first().click();
  await supported(owner,4);
  console.log('Second citizen, duplicate-report form and original reporter passed');
}
(async()=>{const b=await chromium.launch({channel:'chrome'});try{await check(b)}finally{await b.close()}})();
