// Real DOM coverage: npm run test:settings (Playwright + Chromium).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright', {
    paths: [process.cwd(), process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES].filter(Boolean),
}));
const root = new URL('../', import.meta.url);
const fixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/style.css">
<style>
:root { --SmartThemeBodyColor:#35333e; --SmartThemeBlurTintColor:#faf8f1; --SmartThemeBorderColor:#d9d5d3; --SmartThemeQuoteColor:#85769e; }
body { font:16px system-ui,sans-serif; } button,input,select,textarea { font:inherit;color:inherit; }
.text_pole { background:transparent;border:1px solid #d9d5d3;padding:7px;border-radius:5px; }
.menu_button { padding:6px 8px; }
</style><div id="extensionsMenu"></div>
<script type="module">
import { createRuntime } from '/runtime.js';
import { createUi } from '/ui.js';
window.toastr = Object.fromEntries(['info','error','warning','success'].map(k=>[k,()=>{}]));
window.saved = 0;
window.context = { characterId:0, chatId:'fixture', characters:[{name:'A',avatar:'a.png'}],
  chat:[{is_user:true,mes:'Hello'}], chatMetadata:{},
  extensionSettings:{
    'ttotto-sfw':{enabled:true,settingsSchemaVersion:4,autoRefine:false,slowBurnEnabled:false},
    'ttotto-nsfw':{enabled:true,settingsSchemaVersion:3,adultConfirmed:true,armMode:'auto',autoRefine:false,slowBurnEnabled:false},
    cardinject:{perChar:{'a.png':{categories:[{key:'traits',name:'성격',content:'Patient',enabled:false}]}}}
  }, eventSource:{on(){},removeListener(){}}, eventTypes:{},
  setExtensionPrompt(){},saveSettingsDebounced(){saved++;},saveMetadataDebounced(){},saveChat(){},
  generateRaw:async()=>{throw Error('Unexpected model request')},
};
window.runtime = createRuntime(()=>context,{onUi:change=>ui.refresh(change)});
window.ui = createUi(()=>runtime);
await runtime.start();
window.originalControls = [...document.querySelectorAll('input,select,textarea,button')].filter(n=>n.id).map(n=>n.id);
ui.open('sfw');
window.ready = true;
</script>`;

test('settings categories preserve native controls, bindings and primary tabs on mobile and desktop', async t => {
    const server = createServer(async (req, res) => {
        try {
            const path = new URL(req.url, 'http://local').pathname;
            if (path === '/') { res.setHeader('Content-Type', 'text/html'); res.end(fixture); return; }
            if (!/^\/(?:[\w-]+\/)*[\w-]+\.(js|css|html)$/.test(path)) { res.writeHead(404); res.end(); return; }
            res.setHeader('Content-Type', path.endsWith('.css') ? 'text/css' : path.endsWith('.html') ? 'text/html' : 'application/javascript');
            res.end(await readFile(new URL(path.slice(1), root)));
        } catch { res.writeHead(404); res.end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const browser = await chromium.launch({ headless:true, args:['--no-sandbox'],
        ...(process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE} : {}) });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport:{width:375,height:812} });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => window.ready, null, {timeout:10000});
    assert.deepEqual(errors, []);
    for (const kind of ['sfw','nsfw']) {
        const prefix = kind === 'sfw' ? 'tsf' : 'tns';
        await page.locator(`[data-ttu-view="${kind}"]`).click();
        await page.locator(`#${prefix}-tab-settings`).click();
        assert.equal(await page.locator(`#${prefix}-tab-state`).isVisible(), true);
        assert.equal(await page.locator(`#${prefix}-settings-basic`).isVisible(), true);
        assert.equal(await page.locator(`#${prefix}-panel-settings .ttu-settings-tab`).count(), 5);
        for (const [category, control] of [['basic','chat-enabled'],['collection','scene-record-language'],
            ['progress','slow-burn-enabled'],['style','style-length'],['integration','card-link']]) {
            await page.locator(`#${prefix}-category-${category}`).click();
            assert.equal(await page.locator(`#${prefix}-${control}`).isVisible(), true);
            assert.equal(await page.locator(`#${prefix}-panel-settings > .ttu-settings-page:visible`).count(), 1);
        }
        await page.locator(`#${prefix}-card-link`).check();
        assert.equal(await page.locator(`#${prefix}-card-link-box`).isVisible(), true);
        await page.locator(`#${prefix}-card-link-list input`).check();
        assert.deepEqual(await page.evaluate(k => runtime.features[k].getSettings().cardLinkSelected['a.png'], kind), ['traits']);
        await page.locator(`#${prefix}-category-style`).click();
        await page.locator(`#${prefix}-style-length`).selectOption('tight');
        await page.locator(`#${prefix}-global-ban-input`).fill('test limit');
        await page.locator(`#${prefix}-global-ban-add`).click();
        assert.equal(await page.locator(`#${prefix}-global-ban-list`).textContent(), 'test limit×');
        await page.locator(`#${prefix}-global-ban-list button`).click();
        assert.equal(await page.locator(`#${prefix}-global-ban-list`).innerText(), '');
        await page.locator(`#${prefix}-category-collection`).click();
        await page.locator(`#${prefix}-scene-record-language`).selectOption('en');
        await page.locator(`#${prefix}-category-progress`).click();
        await page.locator(`#${prefix}-slow-burn-enabled`).check();
        assert.equal(await page.locator(`#${prefix}-pace-mode`).isDisabled(), true);
        await page.locator(`#${prefix}-tab-state`).click();
        assert.equal(await page.locator(`#${prefix}-panel-settings .ttu-settings-tabs`).isVisible(), false);
        await page.locator(`#${prefix}-tab-settings`).click();
        assert.equal(await page.locator(`#${prefix}-settings-progress`).isVisible(), true);
        await page.keyboard.press('Escape');
        await page.evaluate(k => ui.open(k), kind);
        assert.equal(await page.locator(`#${prefix}-settings-progress`).isVisible(), true);
        assert.equal(await page.locator(`#${prefix}-slow-burn-enabled`).isChecked(), true);
        assert.deepEqual(await page.evaluate(k => {
            const s = runtime.features[k].getSettings(); return [s.styleLength,s.sceneCollection.language,s.cardLinkEnabled];
        }, kind), ['tight','en',true]);
        // Keyboard navigation stays within this mode's secondary tab list.
        await page.locator(`#${prefix}-category-progress`).focus();
        await page.keyboard.press('End');
        assert.equal(await page.locator(`#${prefix}-category-integration`).getAttribute('aria-selected'), 'true');
        await page.keyboard.press('Home');
        assert.equal(await page.locator(`#${prefix}-category-basic`).getAttribute('aria-selected'), 'true');
    }
    assert.deepEqual(await page.evaluate(() => originalControls.filter(id => document.querySelectorAll('#'+id).length !== 1)), []);
    assert.ok(await page.evaluate(() => saved > 0));
    // Narrow widths, large text, and a theme overriding div layout.
    for (const width of [320,375,480,768,1280]) {
        await page.setViewportSize({width,height:844});
        for (const kind of ['sfw','nsfw']) {
            await page.evaluate(k => ui.open(k), kind);
            const prefix = kind === 'sfw' ? 'tsf' : 'tns';
            await page.locator(`#${prefix}-tab-settings`).click();
            for (const key of ['basic','collection','progress','style','integration']) {
                await page.locator(`#${prefix}-category-${key}`).click();
                assert.equal(await page.locator('#ttu-body').evaluate(n => n.scrollWidth > n.clientWidth+1), false, `${width}/${kind}/${key}`);
            }
        }
    }
    await page.setViewportSize({width:375,height:812});
    await page.evaluate(() => ui.open('sfw'));
    await page.locator('#tsf-category-progress').click();
    if (process.env.SETTINGS_SCREENSHOT) await page.screenshot({path:process.env.SETTINGS_SCREENSHOT});
    await page.locator('#tsf-category-basic').click();
    if (process.env.SETTINGS_BASIC_SCREENSHOT) await page.screenshot({path:process.env.SETTINGS_BASIC_SCREENSHOT});
    await page.addStyleTag({content:'dialog div {display:block !important} .menu_button {width:20px !important}'});
    await page.locator('#tsf-category-basic').click();
    assert.equal(await page.locator('#tsf-settings-progress').isVisible(), false);
    assert.equal(await page.locator('#tsf-settings-basic').isVisible(), true);
    await page.evaluate(() => document.body.style.fontSize='22px');
    assert.equal(await page.locator('#ttu-body').evaluate(n => n.scrollWidth > n.clientWidth+1), false);
    await page.evaluate(() => runtime.stop());
    assert.deepEqual(errors, []);
});
