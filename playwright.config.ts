import {defineConfig} from "@playwright/test";
export default defineConfig({
 testDir:"tests/e2e", use:{baseURL:"http://127.0.0.1:4387",launchOptions:{executablePath:process.env.CHROMIUM_PATH}},
 webServer:{command:"npm run start -- --host 127.0.0.1 --port 4387 --strictPort --bypass-lock",url:"http://127.0.0.1:4387",reuseExistingServer:false}
});
