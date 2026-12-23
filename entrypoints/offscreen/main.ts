import { browser } from '#imports';

browser.runtime.onMessage.addListener((message: { playTone?: string }) => {
  if (message.playTone) void new Audio(message.playTone).play();
});
