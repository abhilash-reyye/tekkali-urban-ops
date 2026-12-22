const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'chrome'});
try{
const root='http://localhost:5191';
for(const width of [1366,390,320,1024]){
 const page=await b.newPage({viewport:{width,height:width===320?568:790}});
 page.on('pageerror',err=>console.log(err.message));page.setDefaultTimeout(16000);
 let stage='signup';
 const user={id:'sample-id',email:'resident@example.invalid',user_metadata:{},app_metadata:{},aud:'authenticated',created_at:new Date().toISOString()};
 await page.routeWebSocket('**/*', () => {});
  await page.route('**/auth/v1/**',async route=>{
 const req=route.request();
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, GET, OPTIONS'}});
 if(req.url().includes('/signup')){
 const body=req.postDataJSON();assert.equal(body.data.full_name,'Sample Resident');assert.equal(body.data.role,undefined);
 return route.fulfill({json:user});
 }
 if(req.url().includes('/token')&&stage==='invalid')return route.fulfill({status:400,json:{code:'invalid_credentials',message:'Invalid login credentials'}});
 if(req.url().includes('/token'))return route.fulfill({json:{access_token:'example-access',refresh_token:'example-refresh',expires_in:3600,token_type:'bearer',user}});
 return route.fulfill({json:user});
 });
 await page.route('**/rest/v1/**', r=>r.fulfill({json:r.request().url().includes('/profiles?')?{id:user.id,role:'citizen',full_name:'Sample Resident'}:[]}));  page.setDefaultTimeout(20000);
  await page.route('http://localhost:5191/**', route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.startsWith('/assets/'))return route.fulfill({path:'dist'+path});
    return route.fulfill({path:'dist/index.html',contentType:'text/html'});
  });
  await page.route('**/*tile*/**',route=>route.abort());
 await page.goto(root,{waitUntil:'domcontentloaded'});
 await page.locator('.header-login:visible').first().click();
 await page.locator('#email').waitFor();
 await page.locator('footer a').click();
 await page.locator('#full-name').waitFor();
 await page.fill('#full-name','Sample Resident');await page.fill('#email',user.email);
 await page.fill('#password','short');assert.equal(await page.locator('form').evaluate(el=>el.checkValidity()),false);
 await page.fill('#password','dummy-password');await page.getByRole('button',{name:'Show password'}).click();assert.equal(await page.locator('#password').getAttribute('type'),'text');
 await page.locator('button[type=submit]').click();
 await page.getByText('Check your email').waitFor();
 await page.getByText('Return to login').click();
 stage='invalid';await page.fill('#email',user.email);await page.fill('#password','dummy-password');
 await page.locator('button[type=submit]').click();
 await page.getByRole('alert').waitFor();
 stage='valid';await page.locator('button[type=submit]').click();
 await page.waitForURL(root+'/');
 await page.locator('.section-nav:visible button[aria-label="My Reports"]').first().waitFor();
 console.log(width,'passed');await page.close()
}
}finally{await b.close()}
})();


