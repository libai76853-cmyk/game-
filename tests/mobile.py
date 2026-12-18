"""Optional end-to-end test using Python Playwright and Chromium, with the network off."""
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright


def run():
    html = Path(__file__).resolve().parents[1] / 'dist' / 'shanhe.html'
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        page = browser.new_page(viewport={"width": 390, "height": 844},
                                has_touch=True, is_mobile=True, offline=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        url = "http://127.0.0.1:3570/"
        page.route(url, lambda r: r.fulfill(path=html, content_type="text/html;charset=utf-8"))
        page.goto(url)
        page.set_default_timeout(8000)
        page.wait_for_selector("#hud nav")

        def state():
            return page.evaluate("JSON.parse(localStorage.getItem('shanhe-yi-v1')).game")

        def step(*names):
            for name in names:
                page.locator(f'[data-act="{name}"]:visible').last.click()

        def close():
            page.locator('#panel [aria-label="关闭"]').click()

        step("menu", "fast")
        close()
        route = [44, 55, 53, 34, 45, 46, 47, 24, 25, 15, 5, 4]
        for target in route:
            step("city")
            upgrades = page.locator("#panel .row .btn.primary")
            if upgrades.count():
                upgrades.first.click()
            close()
            step("fill")
            if target == 44:
                page.touchscreen.tap(131, 366)
                assert page.locator("#panel h2").inner_text() == "良田"
            else:
                step("overview", f"locate:{target}")
            step("adopt")
            page.get_by_role("button", name="一键采纳").click()
            step("march")
            assert page.locator("#fight h1").inner_text() == "大捷"
            assert state()["log"][0]["id"] == target
            step("done")
            if target == 4:
                break
            if target == 55:
                before = state()
                page.reload()
                page.wait_for_selector("#hud nav")
                assert state() == before
                for member in (3, 2):
                    step("heroes", f"member:{member}", "replace:2")
                    assert state()["lineup"][2] == member
                    close()
            if not state()["orders"]:
                step("fill")
                raid = state()["raid"]
                if raid:
                    step("army", "type:" + str((raid["type"] + 2) % 3))
                    close()
                step("day", "advance")
                if page.locator("#fight.show").count():
                    step("done")

        assert state()["end"] == "victory"
        step("reports", "report:0", "skip", "done")
        close()
        step("menu", "restart", "new:1")
        assert state()["hard"] and not state()["end"]
        assert not errors, errors
        print("手机离线战役、存档、换将、回放与重开通过")
        browser.close()


if __name__ == "__main__":
    run()
