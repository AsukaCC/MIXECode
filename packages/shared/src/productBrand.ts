export const PRODUCT_NAME = "MIXE Code";
export const CONNECT_NAME = "MIXE Connect";
export const CHAT_NAME = "MIXE Chat";

/** Only for static translation templates, before ICU variables or JSX children are inserted. */
export function brandMessageTemplate(template: string): string {
  if (!template.includes("T3")) return template;
  return template
    .replaceAll("T3 Code", PRODUCT_NAME)
    .replaceAll("T3 Connect", CONNECT_NAME)
    .replaceAll("T3 Chat", CHAT_NAME)
    .replace(/\bT3(?=[ -](?:[Ss]erver|服务器|サーバー|서버))/g, PRODUCT_NAME)
    .replace(/((?:[Ss]erveur|[Ss]ervidor|[Ss]erwer|[Сс]ервер)(?: de)? )T3\b/g, `$1${PRODUCT_NAME}`)
    .replace(/\bT3\b/g, "MIXE");
}
