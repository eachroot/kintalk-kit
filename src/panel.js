import css from "./style.css" with { type: "text" };

export function panel(script) {
  let region = document.querySelector("[data-kintalk-comments]");
  if (region) return region;

  region = document.createElement("section");
  region.className = "kintalk-comments";
  region.setAttribute("data-kintalk-comments", "");
  region.setAttribute("aria-labelledby", "nostr-comments-title");
  // Only this constant skeleton is HTML. All site, relay and reader text uses textContent.
  region.innerHTML = `
    <h2 id="nostr-comments-title"></h2>
    <ol data-comments></ol>
    <p data-no-comments hidden></p>
    <p data-relay-status aria-live="polite"></p>
    <form hidden>
      <p data-reply-label></p>
      <button type="button" data-clear-reply hidden></button>
      <label><textarea name="comment" rows="3" maxlength="4000" required></textarea></label>
      <button type="submit"></button>
      <button type="button" data-discard hidden></button>
    </form>
    <p data-comment-status role="status"></p>`;
  const target = document.getElementById("nostr-comments");
  if (target) target.append(region);
  else {
    region.id = "nostr-comments";
    if (document.body.contains(script)) script.before(region);
    else (document.querySelector("article") || document.querySelector("main") || document.body).append(region);
  }
  return region;
}

export function applyStyle(script, region) {
  const style = document.createElement("style");
  if (script.nonce) style.nonce = script.nonce;
  style.textContent = css;
  document.head.append(style);
  const theme = script.dataset.theme;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    region.dataset.theme = theme === "dark" || (theme !== "light" && media.matches) ? "dark" : "light";
  };
  apply();
  if (!theme || theme === "auto") media.addEventListener("change", apply);
}

const labels = {
  heading: ["Comments", "评论"],
  empty: ["No comments yet.", "还没有留言。"],
  comment: ["Leave a comment", "写下你的评论"],
  cancel: ["Cancel reply", "取消回复"],
  edit: ["Edit comment", "编辑评论"],
  reply: ["Reply", "回复"],
  replying: ["Replying to ", "回复 "],
  submit: ["Sign and send", "签名并发送"],
  retry: ["Retry sending", "重新发送"],
  alternate: ["Open the HTTPS article to comment", "在 HTTPS 文章页留言"],
  identity: ["Post as", "评论身份"],
  guest: ["Guest", "访客"],
  nostr: ["Nostr signer", "Nostr 签名器"],
  temporary: ["Temporary guest", "临时访客"],
  useTemporary: ["Use a temporary guest for this page", "仅本页使用临时访客身份"],
  send: ["Post comment", "发表评论"],
  sendReply: ["Post reply", "发表回复"],
  guestInfo: ["Comments are public. Your guest identity stays in this browser for this site. Clearing site data removes it.", "评论公开可见。浏览器会为这个网站保存你的访客身份。清除本站数据后，你将无法继续使用这个身份。"],
  temporaryInfo: ["Comments are public. This guest identity lasts until you reload or leave this page.", "评论公开可见。刷新或离开本页后，临时访客身份将失效。"],
  nostrInfo: ["Comments are public. Review the message in your Nostr signer before approving it.", "评论公开可见。请在 Nostr 签名器中核对内容后再确认。"],
  storage: ["Your guest identity could not be saved or accessed. Nothing was sent. Choose a temporary guest or a Nostr signer, then send again.", "无法保存或读取访客身份，评论尚未发送。可选择临时访客或 Nostr 签名器后重新发送。"],
  connecting: ["Connecting to the relay…", "正在连接中继…"],
  online: ["Relay connected", "已连接中继"],
  denied: ["The relay declined this subscription.", "中继拒绝了这次订阅。"],
  offline: ["Relay offline. Reconnecting…", "中继已断开，正在重连…"],
  signer: ["Enable a NIP-07 browser signer to post.", "请先启用 NIP-07 浏览器签名器。"],
  length: ["Enter a comment of up to 8,000 bytes.", "请填写评论，内容最多 8000 字节。"],
  invalid: ["The signature or signed text is invalid.", "签名或签名内容无效。"],
  disconnected: ["Reconnect before retrying the signed comment.", "重新连接后，请重新发送这条已签名的评论。"],
  pending: ["Waiting for relay acknowledgement…", "正在等待中继确认…"],
  timeout: ["No acknowledgement. Retry the same signed comment.", "还没收到中继确认，可以重新发送这条评论。"],
  failed: ["Could not send. Retry when connected.", "发送失败，请在连接后重试。"],
  cancelled: ["Signing was cancelled or failed.", "签名已取消或失败。"],
  delivered: ["Comment delivered to the relay.", "中继已收到评论。"],
  rejected: ["The relay declined this comment.", "中继拒绝了这条评论。"],
  context: ["Open the article over HTTPS to use comments.", "请使用 HTTPS 打开文章以启用评论。"],
  config: ["Check the article identifier and WSS relay address.", "请检查文章标识和 WSS 中继地址。"],
};

export function translator(script) {
  return key => {
    if (!key) return "";
    const lang = script.dataset.lang || document.documentElement.lang || navigator.language;
    return labels[key][/^zh/i.test(lang) ? 1 : 0];
  };
}

export function addIdentity(form) {
  const field = document.createElement("label");
  field.className = "kintalk-identity";
  field.innerHTML = '<span data-identity-label></span><select data-identity>' +
    '<option value="guest"></option><option value="nostr"></option>' +
    '<option value="temporary" hidden></option></select>';
  form.querySelector("label").after(field);
  const info = document.createElement("small");
  info.dataset.identityInfo = "";
  const temporary = document.createElement("button");
  temporary.type = "button";
  temporary.dataset.temporary = "";
  temporary.hidden = true;
  field.after(info, temporary);
  return { mode: field.querySelector("select"), info, temporary };
}

export function localize(region, script, t, update) {
  const find = selector => region.querySelector(selector);
  const label = find("label");
  const caption = document.createTextNode("");
  for (const node of [...label.childNodes]) if (node.nodeType === Node.TEXT_NODE) node.remove();
  label.prepend(caption);
  const mode = find("[data-identity]");
  function apply() {
    find("h2").textContent = t("heading");
    find("[data-no-comments]").textContent = t("empty");
    find("[data-clear-reply]").textContent = t("cancel");
    find("[data-discard]").textContent = t("edit");
    const link = find("[data-comment-alternate] a");
    if (link) link.textContent = t("alternate");
    caption.data = t("comment");
    find("[data-identity-label]").textContent = t("identity");
    for (const option of mode.options) option.textContent = t(option.value);
    find("[data-temporary]").textContent = t("useTemporary");
    for (const button of region.querySelectorAll("[data-reply]")) button.textContent = t("reply");
    update();
  }
  apply();
  if (!script.dataset.lang) new MutationObserver(apply).observe(document.documentElement, {
    attributes: true, attributeFilter: ["lang"],
  });
}
