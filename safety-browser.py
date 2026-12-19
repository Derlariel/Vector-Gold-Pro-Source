"""Offline browser integration with synthetic quotes only. Requires Edge and Playwright."""
import os
import subprocess
import tempfile

from playwright.sync_api import sync_playwright


def exercise():
    with sync_playwright() as api:
        browser = api.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 940})
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.set_default_timeout(12000)
        url = "http://127.0.0.1:24836/"
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
        page.goto(url)
        page.wait_for_function("Safety.owner()")
        page.click("#safePanel summary")
        other = context.new_page()
        other.goto(url)
        other.wait_for_selector("#safeOther")
        assert other.locator("body").evaluate("(el)=>el.inert")
        other.close()
        page.click("#safeKill")
        assert page.locator("#send").is_disabled()
        page.reload()
        page.wait_for_function("Safety.owner() && Safety.general()==='HALT'")
        assert page.locator("#send").is_disabled()
        page.click("#safeKill")
        page.click("#safeResume")
        page.wait_for_function("!Safety.general()")
        page.click("#safePanel summary")
        page.set_viewport_size({"width": 390, "height": 840})
        assert page.locator("body").evaluate("(e)=>e.scrollWidth") <= 390
        page.evaluate("""()=>{
          const t=Math.floor(Date.now()/300000)*300000
          const q={t:t+1500,session:'1_2',symbol:'XAUUSD',bid:364985,ask:365000,contract:100,leverage:100}
          const s={...q,t,m:5,asof:t+500,gap:500,p:.7,scores:[.7,.8,.6],vote:1,regime:1,higher:15,train:300}
          const b=window.DecisionPanel.state()
          const r=Decision.record(b,s,q,{},q.t)
          window.CapitalPanel.onQuote(q,true)
          const real=Date.now
          Date.now=()=>q.t
          window.CapitalPanel.onSignal(r,q)
          Date.now=real
          Safety.checkpoint()
        }""")
        state = "JSON.parse(localStorage.getItem('vectorFree1.paper-v9')).small.accounts[0]"
        assert page.evaluate(state + ".pos.steps") == 1
        page.reload()
        page.wait_for_function("Safety.owner()")
        page.wait_for_function("window.DecisionPanel.state().rows[0].recovering")
        page.evaluate("""()=>{
          const b=window.DecisionPanel.state(), r=b.rows[0]
          const q={t:r.at+91000,session:'1_2',symbol:'XAUUSD',bid:364500,ask:364515,contract:100,leverage:100}
          window.CapitalPanel.onQuote(q,true)
          Decision.tick(b,q)
          Safety.checkpoint()
        }""")
        page.wait_for_selector("#wfRefresh:enabled")
        assert page.is_enabled("#wfRun"), (page.inner_text("#wfStatus"), errors)
        assert "29,435" in page.inner_text("#wfHistory")
        page.select_option("#wfThreshold", "55")
        page.click("#wfRun")
        page.wait_for_selector("#wfRefresh:enabled", timeout=60000)
        assert page.is_visible("#wfReport"), (page.inner_text("#wfStatus"), errors)
        assert page.locator("#wfBody tr").count() == 7
        assert "77 " in page.inner_text("#wfNet")
        assert "24.3%" in page.inner_text("#wfMC")
        assert page.locator("#wfAccounts tr").count() == 4
        assert page.locator("#wfGates tr").count() == 7
        assert page.locator("#wfNews tr").count() == 3
        assert "-3.21" in page.inner_text("#wfAccounts")
        assert "300.00" in page.inner_text("#wfAccounts")
        with page.expect_download() as replay:
            page.click("#wfPortfolio")
        assert replay.value.suggested_filename == "Vector-Replay-archive-55-60m.csv"
        with open(replay.value.path(), encoding="utf8") as csv:
            data = csv.read()
            assert "before,300,24," in data and "after,300,0," in data and "FOMC," in data
        assert page.locator("body").evaluate("(e)=>e.scrollWidth") <= 390
        with page.expect_download() as download:
            page.click("#wfExport")
        assert download.value.suggested_filename == "Vector-Walk-archive-55-60m.csv"
        page.select_option("#wfThreshold", "60")
        assert page.locator("#wfReport").is_hidden()
        assert page.locator("#wfAdaptive").is_hidden()
        assert page.is_disabled("#wfPortfolio")
        assert not errors, errors
        assert page.evaluate(state + ".cash") == 29829
        assert page.evaluate(state + ".recovered") == 1
        assert page.evaluate("window.DecisionPanel.state().recoveryNet") == -500
        browser.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        server = subprocess.Popen(["node", "server.mjs"], stdout=subprocess.PIPE,
                                  env={"PATH": os.environ["PATH"],"APPDATA":folder,
                                       "PORT":"24836", "SystemRoot":os.environ.get("SystemRoot","")})
        try:
            assert server.stdout.readline().startswith(b"Vector local")
            exercise()
        finally:
            server.terminate()
            server.wait(timeout=10)

