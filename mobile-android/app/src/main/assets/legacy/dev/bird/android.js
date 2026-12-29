/* Android-only device adapters. Original web application remains unchanged. */
(() => {
  if (window.__zhuyeAdaptersLoaded) return;
  window.__zhuyeAdaptersLoaded = true;
  if (document.querySelector("header nav") && !location.pathname.includes("/journey/")) {
    const a = document.createElement("a");
    a.href = "/dev/journey/index.html";
    a.textContent = "随行";
    document.querySelector("header nav").append(a);
  }
  if (!window.ZhuyeAndroid) return;
  window.print = () => ZhuyeAndroid.printPage();
  async function saveLink(link) {
    try {
      const blob = await (await fetch(link.href)).blob();
      if (blob.size > 32 * 1024 * 1024) throw Error("文件超过32MB，请分批保存");
      const reader = new FileReader();
      reader.onload = () => ZhuyeAndroid.save(link.download || "逐野导出", blob.type || "application/octet-stream", String(reader.result).split(",")[1]);
      reader.readAsDataURL(blob);
    } catch (error) { alert("保存未完成：" + error.message); }
  }
  const originalClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && /^(blob:|data:)/.test(this.href)) { saveLink(this); return; }
    return originalClick.call(this);
  };
  document.addEventListener("click", event => {
    const link = event.target.closest("a[download]");
    if (!link || !/^(blob:|data:)/.test(link.href)) return;
    event.preventDefault();
    saveLink(link);
  }, true);
  if (!window.SpeechRecognition && !window.webkitSpeechRecognition) {
    class AndroidSpeech {
      constructor() { this.lang = "zh-CN"; }
      start() {
        const done = e => {
          cleanup();
          if (this.onresult) this.onresult({ results: [[{ transcript: e.detail }]] });
          if (this.onend) this.onend();
        };
        const cancel = () => {
          cleanup();
          if (this.onerror) this.onerror({ error: "aborted" });
          if (this.onend) this.onend();
        };
        const cleanup = () => {
          window.removeEventListener("zhuye:speech", done);
          window.removeEventListener("zhuye:speechcancel", cancel);
        };
        window.addEventListener("zhuye:speech", done);
        window.addEventListener("zhuye:speechcancel", cancel);
        ZhuyeAndroid.speech();
      }
      stop() {}
    }
    window.SpeechRecognition = AndroidSpeech;
  }
})();
