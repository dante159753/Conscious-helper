import { app } from "electron";

if (require("electron-squirrel-startup")) app.quit();

app.whenReady().then(() => {
  console.log("Conscious Helper started");
});

app.on("window-all-closed", () => {
  // Don't quit on window close — we live in the tray
});
