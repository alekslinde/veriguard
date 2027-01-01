// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The same address, written the other ways a message writes it. Each has to
// score as the plain link does, in both directions. Probed 2026-12-24.

import { describe, expect, it } from "vitest";
import {
  analyzeContent,
  checkEmail,
  checkSms,
  checkUrl,
  UNEXPANDED_SHORTENER_NOTE,
} from "@veriguard/detect/scamDetector";
import { isShortened } from "../packages/detect/src/urlExpander";
import { stripTrackingParams, withScheme } from "../packages/detect/src/urlSanitizer";

const BAD = "https://amazon-login.tk/x";
const safeLink = (url: string) =>
  `https://aus01.safelinks.protection.outlook.com/?url=${encodeURIComponent(url)}&data=05`;
const cards = async (text: string, fetcher?: Parameters<typeof analyzeContent>[3]) =>
  (await analyzeContent(text, undefined, "AU", fetcher)).filter((c) => c.kind === "url");
const worst = async (text: string) => Math.max(...(await cards(text)).map((c) => c.result.score));

describe("a scheme in capitals", () => {
  it.each(["Https://amazon-login.tk/x", "HTTPS://AMAZON-LOGIN.TK/X"])("scores %s as the plain link", async (link) => {
    expect(checkUrl(link, undefined, "AU").score).toBe(checkUrl(BAD, undefined, "AU").score);
    expect(await worst(`See ${link}`)).toBe(await worst(`See ${BAD}`));
  });

  it("reads a scheme with missing slashes", () => {
    expect(checkUrl("https:/amazon-login.tk/x", undefined, "AU").verdict).toBe("likely_scam");
  });

  it("keeps a genuine text safe", () => {
    const text = (scheme: string) => `Australia Post: track your parcel at ${scheme}://auspost.com.au/track`;
    expect(checkSms(text("Https"), undefined, "AU").score).toBe(checkSms(text("https"), undefined, "AU").score);
  });

  it("does not take a host that starts with http for a scheme", () => {
    expect(checkUrl("httpbin.org/get", undefined, "AU").score).toBe(0);
    expect(withScheme("http:8080/x")).toBe("https://http:8080/x");
  });

  it.each(["http//amazon-login.tk/x", "https//amazon-login.tk/x", "https;//amazon-login.tk/x", "Https.//amazon-login.tk/x"])(
    "reads %s, typed without its colon",
    (link) => {
      expect(withScheme(link)).toMatch(/^https?:\/\/amazon-login\.tk\/x$/i);
      expect(checkUrl(link, undefined, "AU").verdict).toBe("likely_scam");
    },
  );

  it("strips tracking from a capitalised link and leaves a bare one bare", () => {
    expect(stripTrackingParams("Https://a.example/x?utm_source=1")).toBe("https://a.example/x");
    expect(stripTrackingParams("httpbin.org/x?utm_source=1")).toBe("httpbin.org/x");
  });
});

describe("a link with another address inside it", () => {
  const plain = checkUrl(BAD, undefined, "AU").score;

  it.each([
    ["a parameter", `https://www.google.com/url?q=${BAD}`],
    ["an encoded one", `https://shop.example.com/login?returnUrl=${encodeURIComponent(BAD)}`],
    ["a government site", `https://www.ato.gov.au/redirect?url=${encodeURIComponent(BAD)}`],
    ["capitals", "https://www.google.com/url?q=Https://amazon-login.tk/x"],
    ["harmless ones in front", `https://www.google.com/url?a=https://example.com&b=https://example.org&q=${BAD}`],
    ["a redirect inside a redirect", `https://www.google.com/url?q=${encodeURIComponent(`https://www.google.com/url?q=${encodeURIComponent(BAD)}`)}`],
    ["a redirect inside a redirect, not encoded", `https://www.google.com/url?q=https://www.google.com/url?q=${BAD}`],
    ["the path", "https://abc.r.us-east-1.awstrack.me/L0/https:%2F%2Famazon-login.tk%2Fx/1/0100"],
    ["the fragment", `https://example.com/go#${BAD}`],
    ["no scheme", "https://shop.example.com/login?next=//amazon-login.tk/x"],
    ["no scheme and three slashes", "https://shop.example.com/login?next=///amazon-login.tk/x"],
    ["no scheme and many slashes, encoded", "https://shop.example.com/login?next=%2F%2F%2F%2F%2Famazon-login.tk/x"],
    ["no scheme and one slash encoded", "https://shop.example.com/login?next=/%2Famazon-login.tk/x"],
    ["no scheme and mixed slashes", "https://shop.example.com/login?next=/%5C/amazon-login.tk/x"],
    ["no scheme and a tab between the slashes", "https://shop.example.com/login?next=/%09/amazon-login.tk/x"],
    ["no scheme and a line break after the slashes", "https://shop.example.com/login?next=//%0D%0Aamazon-login.tk/x"],
    ["no scheme and a space in front", "https://shop.example.com/login?next=%20//amazon-login.tk/x"],
    ["no scheme and an encoded letter", "https://shop.example.com/login?next=//%61mazon-login.tk/x"],
    ["no scheme and a name in front of the host", "https://shop.example.com/login?next=//:@amazon-login.tk/x"],
    ["backslashes", "https://shop.example.com/login?next=https:%5C%5Camazon-login.tk/x"],
    ["one slash", "https://shop.example.com/login?next=https:/amazon-login.tk/x"],
    ["no slashes", "https://shop.example.com/login?next=https:amazon-login.tk/x"],
    ["no slashes, encoded", "https://shop.example.com/login?next=https%3Aamazon-login.tk/x"],
    ["no slashes and a name in front of the host", "https://shop.example.com/login?next=https:1@amazon-login.tk/x"],
    ["an encoded letter", "https://shop.example.com/login?next=%68ttps://amazon-login.tk/x"],
    ["a stray percent sign", `https://shop.example.com/login?off=100%&next=${encodeURIComponent(BAD)}`],
    ["a name in front of the host", "https://shop.example.com/login?next=https://auspost.com.au@amazon-login.tk/x"],
    ["a markup ampersand", `https://shop.example.com/login?a=1&amp;next=${BAD}`],
  ])("scores it as the plain link does, in %s", (_, link) => {
    const result = checkUrl(link, undefined, "AU");
    expect(result.score).toBe(plain);
    expect(result.flags[0]).toMatch(/^Has another address inside it.*amazon-login\[\.\]tk/);
    // The rows still add up to the score.
    expect(result.signals?.reduce((sum, s) => sum + s.points, 0)).toBe(plain);
  });

  it.each([
    ["https://parcel-fee.top/x", "suspicious"],
    ["https://bit.ly/abc", "suspicious"],
    ["https://abc.pages.dev/x", "suspicious"],
    ["https://xn--mazon-3ve.com/x", "likely_scam"],
  ])("carries the warning %s earns by itself", (inside, verdict) => {
    const alone = checkUrl(inside, undefined, "AU");
    const result = checkUrl(`https://www.google.com/url?q=${inside}`, undefined, "AU");
    expect(alone.verdict).toBe(verdict);
    expect(result.verdict).toBe(verdict);
  });

  // The first letter of each is not an English one.
  it.each(["//%D0%B0uspost-help.tk/", "//аuspost-help.tk/", "///%D0%B0uspost-help.tk/", "//%E6%97%A5%E6%9C%AC.tk/"])(
    "finds %s, in another alphabet",
    (inside) => {
      const alone = checkUrl(new URL(inside, "https://shop.example.com/").href, undefined, "AU");
      const result = checkUrl(`https://www.ato.gov.au/x?back=${inside}`, undefined, "AU");
      expect(alone.score).toBeGreaterThanOrEqual(30);
      expect(result.score).toBe(alone.score);
      expect(result.flags[0]).toMatch(/^Has another address inside it/);
    },
  );

  it("finds a listed malicious site inside", () => {
    const blocklist = { has: (host: string) => host === "ordinary.example" };
    expect(checkUrl("https://www.google.com/url?q=https://ordinary.example/x", blocklist, "AU").verdict).toBe("likely_scam");
  });

  it("still lists what is odd about the link itself", () => {
    expect(checkUrl(`http://shop.example.com/?next=${BAD}`, undefined, "AU").signals).toContainEqual(
      expect.objectContaining({ text: expect.stringMatching(/^No secure connection/), points: 0 }),
    );
  });

  it("looks inside a link that a mail filter has re-encoded", () => {
    const wrapped = "https://urldefense.proofpoint.com/v2/url?u=https-3A__www.google.com_url-3Fq-3Dhttps-3A__amazon-2Dlogin.tk_x&d=Dw";
    expect(checkUrl(wrapped, undefined, "AU").score).toBe(plain);
  });

  it("keeps a worse score of its own", () => {
    const link = "https://commbank-login.tk/x?next=https://parcel-fee.top/x";
    expect(checkUrl(link, undefined, "AU").flags.join("\n")).not.toMatch(/another address inside/);
  });

  it.each([
    "https://www.ato.gov.au/login?returnUrl=https%3A%2F%2Fmy.gov.au%2Fhome",
    "https://accounts.google.com/o/oauth2/auth?redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback",
    // A sign-in that returns to a program on the reader's own computer
    "https://accounts.google.com/o/oauth2/auth?client_id=1&redirect_uri=http://127.0.0.1:8085/",
    "https://login.microsoftonline.com/common/oauth2/authorize?redirect_uri=http%3A%2F%2Flocalhost%3A1234",
    "https://sso.example.com/start?next=http://192.168.1.20/",
    "https://sso.example.com/start?next=http://10.0.0.5/",
    "https://sso.example.com/start?next=http://172.20.0.5/",
    "https://sso.example.com/start?next=http://0.0.0.0:3000/",
    "https://sso.example.com/start?next=http://169.254.10.1/",
    "https://sso.example.com/start?next=http://100.101.102.103/",
    "https://wa.me/?text=https%3A%2F%2Fwww.anzacdayride.org.au%2F",
    "https://sso.example.com/start?next=http://[::1]:3000/",
    "https://sso.example.com/start?next=http://[::]:3000/",
    "https://sso.example.com/start?next=http%3A%2F%2F%5B%3A%3A1%5D%3A3000%2F",
    "https://sso.example.com/start?next=http://[fc00::5]/",
    "https://sso.example.com/start?next=http://[fd12:3456:789a::5]/",
    "https://sso.example.com/start?next=http://[fe80::5]/",
    "https://sso.example.com/start?next=http://[febf::5]/",
    "https://sso.example.com/start?next=http://[::ffff:127.0.0.1]:3000/",
    "https://sso.example.com/start?next=http://[::ffff:7f00:1]/",
    "https://sso.example.com/start?next=http://[::ffff:0.0.0.0]/",
    "https://sso.example.com/start?next=http://[::ffff:192.168.1.5]/",
    "https://sso.example.com/start?next=http://[::ffff:10.0.255.5]/",
    // A program of the reader's own that serves IPFS
    "https://sso.example.com/start?next=http://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi.ipfs.localhost:8080/",
    "https://sso.example.com/start?next=http://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi.ipfs.localhost.:8080/",
    // A scheme or a port, and no host
    "https://shop.example.com/x?proxy=http:8080",
    "https://shop.example.com/x?proxy=http:65535/status",
    "https://shop.example.com/x?scheme=https:&id=1",
    "https://shop.example.com/x?scheme=https:",
    "https://shop.example.com/x?q=what%20does%20http:%20mean",
    // Slashes that lead nowhere else
    "https://shop.example.com/login?next=/account//orders",
    "https://shop.example.com/login?next=//&id=1",
    "https://shop.example.com/login?next=/x&sep=///",
    "https://shop.example.com/search?q=and/or",
    // Worth 10 and 20 alone
    "https://sso.example.com/start?back=https://secure.example.org/",
    "https://www.google.com/url?q=https://my-nice-little-shop.example/",
    "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fwww.abc.net.au%2Fnews",
    "https://abc.r.us-east-1.awstrack.me/L0/https:%2F%2Fwww.example.com%2Foffers/1/0100",
    "https://www.google.com/search?q=shoes",
    "https://www.google.com/search?q=https%3A%2F%2Fwww.bunnings.com.au",
  ])("leaves an ordinary one alone: %s", (link) => {
    const { verdict, flags } = checkUrl(link, undefined, "AU");
    expect(verdict).toBe("safe");
    expect(flags.join("\n")).not.toMatch(/another address inside/);
  });

  it("judges the address inside by its site, not by its length or the word login", () => {
    const back = `http://library.uni.example/login/verify?${"x".repeat(200)}`;
    const { flags } = checkUrl(`https://sso.uni.example/cas?service=${encodeURIComponent(back)}`, undefined, "AU");
    expect(flags.join("\n")).not.toMatch(/another address inside/);
  });

  it.each(["http://10.evil.tk/", "http://127.0.0.1.evil.tk/", "http://localhost.evil.tk/", "http://100.63.1.1/", "http://100.128.1.1/", "http://169.253.1.1/", "http://0.0.0.1/", "http://210.1.2.3/", "http://[2001:db8::1]/", "//[2001:db8::1]/", "http%3A%2F%2F%5B2001%3Adb8%3A%3A1%5D%2F", "http://[::2]/", "http://[::1:1]/", "http://[fec0::1]/", "http://[fe7f::1]/", "http://[fb00::1]/", "http://[fe00::1]/", "http://[fd::1]/", "http:203.0.113.9/", "http:3405803785/", "http://[::ffff:203.0.113.9]/", "http://[::ffff:172.32.0.1]/", "http://[::ffff:0:7f00:1]/", "http://[64:ff9b::7f00:1]/", "http://notlocalhost.tk/", "http://bafybeigdyrzt5sfp7udm7hu.ipfs.notlocalhost/"])("is not fooled by %s", (inside) => {
    expect(checkUrl(`https://sso.example.com/start?next=${inside}`, undefined, "AU").score).toBeGreaterThanOrEqual(30);
  });

  it("calls a government site verified only while the link stays on listed sites", () => {
    const verified = (link: string) => checkUrl(link, undefined, "AU").flags.join("\n").includes("A real Australian government website");
    expect(verified("https://www.ato.gov.au/x")).toBe(true);
    expect(verified("https://www.ato.gov.au/x?next=https://my.gov.au/")).toBe(true);
    expect(verified("https://www.ato.gov.au/x?next=https://unknown.example/")).toBe(false);
    expect(verified("https://www.ato.gov.au/x?next=/account")).toBe(true);
    expect(verified("https://www.ato.gov.au/x?utm_source=a%20//b")).toBe(true);
    expect(verified("https://www.ato.gov.au/x?scheme=http:")).toBe(true);
    expect(verified("https://www.ato.gov.au/x?next=http:my.gov.au/")).toBe(true);
    expect(verified("https://www.ato.gov.au/x?next=http:unknown.example/")).toBe(false);
    expect(verified("https://www.ato.gov.au/x?next=///my.gov.au/")).toBe(true);
    expect(verified("https://www.ato.gov.au/x?next=///unknown.example/")).toBe(false);
    expect(verified("https://www.ato.gov.au/x?next=//%D0%B0.example/")).toBe(false);
  });

  it("does not let the real site vouch for where it forwards to", () => {
    const text = (link: string) => `Australia Post: track your parcel at ${link}`;
    const score = (link: string) => checkSms(text(link), undefined, "AU").score;
    const own = score("https://auspost.com.au/track");
    expect(score("https://auspost.com.au/track?url=https://auspost.com.au/home")).toBe(own);
    expect(score("https://auspost.com.au/track?url=https://parcels.example.net/x")).toBeGreaterThan(own);
    expect(score("https://auspost.com.au/track?back=https://parcel-fee.top/x")).toBeGreaterThan(own);
    expect(score("https://auspost.com.au/track?url=https:parcels.example.net/x")).toBeGreaterThan(own);
    // There is an address here, but not one that can be read.
    expect(score("https://auspost.com.au/track?url=https://[parcels/x")).toBeGreaterThan(own);
  });

  // Sign-in and return links between sites of one organisation, or to a clean one.
  it.each([
    ["AU", "Your myGov code is 123456. Do not share it. https://my.gov.au/x", "?returnUrl=https://www.ato.gov.au"],
    ["AU", "Your myGov code is 123456. Do not share it. https://my.gov.au/x", "?url=https://www.ato.gov.au"],
    ["AU", "myGov: you have a new message https://my.gov.au/x", "?ref=https://www.google.com"],
    ["GB", "HMRC: your tax calculation is ready https://www.gov.uk/x", "?returnUrl=https%3A%2F%2Fwww.tax.service.gov.uk%2F"],
    ["GB", "Royal Mail: your parcel is coming https://www.royalmail.com/x", "?returnUrl=https%3A%2F%2Fwww.royalmail.co.uk%2F"],
    ["IE", "An Post: your parcel is coming https://www.anpost.com/x", "?returnUrl=https%3A%2F%2Fwww.anpost.ie%2F"],
    ["CA", "CRA: you have new mail https://www.canada.ca/x", "?returnUrl=https%3A%2F%2Fapps.cra-arc.gc.ca%2F"],
    ["CA", "Purolator: your parcel is coming https://www.purolator.com/x", "?url=https://www.purolator.com/y"],
    ["US", "IRS: sign in https://www.irs.gov/x", "?returnUrl=https%3A%2F%2Fapi.id.me%2F"],
    ["US", "Amazon: your order shipped https://www.amazon.com/ap/signin", "?openid.ns=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0&openid.return_to=https%3A%2F%2Fwww.amazon.com%2F"],
  ])("still trusts the real site when it returns to a clean one: %s %s%s", (region, text, query) => {
    expect(checkSms(text + query, undefined, region).score).toBe(checkSms(text, undefined, region).score);
    expect(checkSms(text + "?returnUrl=https://parcel-fee.top/x", undefined, region).score).toBeGreaterThan(
      checkSms(text, undefined, region).score,
    );
  });

  it("counts a site once, however often the link repeats it", () => {
    const harmless = (name: string) => Array.from({ length: 30 }, (_, i) => `${name}${i}=https://ok.example/${name}${i}`).join("&");
    const link = `https://a.example/?${harmless("a")}&b=https://secure-login.tk/&${harmless("c")}`;
    expect(checkUrl(link, undefined, "AU").score).toBeGreaterThanOrEqual(checkUrl("https://secure-login.tk/", undefined, "AU").score);
  });

  // Which names are copied depends on the region: HMRC means nothing in Australia.
  it("judges the address inside by the reader's own region", () => {
    const link = "https://www.google.com/url?q=https://hmrc-refund.com/x";
    expect(checkUrl(link, undefined, "GB").verdict).toBe("likely_scam");
    expect(checkUrl(link, undefined, "AU").verdict).toBe("safe");
    const text = "HMRC: your tax calculation is ready https://www.gov.uk/x";
    expect(checkSms(`${text}?returnUrl=https://hmrc-refund.com/x`, undefined, "GB").verdict).toBe("likely_scam");
  });

  // A company's own link leads to its other sites, which carry its name too.
  it.each([
    ["Qantas", "https://www.qantas.com/offers", "to", "https://www.qantasloyalty.com/"],
    ["Qantas ", "https://www.qantas.com/offers", "to", "https://secure.qantasloyalty.com/"],
    ["Telstra ", "https://www.telstra.com.au/x", "to", "https://telstra-careers.zendesk.com/"],
    ["NAB ", "https://www.nab.com.au/x", "to", "https://www.nabsecurities.com/"],
    ["Amazon", "https://www.amazon.com.au/x", "to", "https://www.amazonlogistics.com/"],
    ["Telstra", "https://www.telstra.com.au/login", "redirect_uri", "https://telstra.okta.com/oauth2/callback"],
    ["Medibank", "https://www.medibank.com.au/feedback", "link", "https://medibank.qualtrics.com/jfe/form/SV_1"],
    ["NAB", "https://www.nab.com.au/x", "to", "https://nab-events.com/"],
    ["nib", "https://www.nib.com.au/x", "to", "https://nib-events.com/"],
  ])("accepts %s's own name on a site its link leads to", (name, link, param, inside) => {
    const text = `${name}: read more at ${link}`;
    expect(checkSms(`${text}?${param}=${inside}`, undefined, "AU").score).toBe(checkSms(text, undefined, "AU").score);
    expect(checkUrl(`${link}?${param}=${inside}`, undefined, "AU").verdict).toBe("safe");
    // Its name on a stranger's site is still a copy when the link is not its own.
    expect(checkUrl(`https://www.google.com/url?q=${inside}`, undefined, "AU").verdict).toBe("likely_scam");
  });

  it.each([
    "appeal", "avenue", "biscuits", "bridge", "centenary", "centre", "cottage", "cove", "dawnservice", "day", "fields", "gallipoli",
    "health", "hill", "history", "hotel", "house", "legends", "march", "memorial", "museum", "parade", "park", "portal", "reserve",
    "ride", "road", "spirit", "square", "station", "street", "terrace", "tours", "trek", "walk", "weekend",
  ])("does not take anzac%s for a copy of the bank", (word) => {
    expect(checkUrl(`https://anzac${word}.example/`, undefined, "AU").verdict).toBe("safe");
  });

  it("accepts a card processor's own name", () => {
    expect(checkUrl("https://www.chase.com/x?returnUrl=https://www.chasepaymentech.com/", undefined, "US").score).toBeLessThan(20);
    expect(checkUrl("https://www.chase.com/x?returnUrl=https://www.chasepayment.com/", undefined, "US").verdict).toBe("likely_scam");
  });

  // Some go by another name at a service they use.
  it.each([
    ["AU", "https://auspost.com.au/out", "https://australiapost.zendesk.com/hc"],
    ["AU", "https://my.gov.au/x", "https://mygov.qualtrics.com/jfe"],
    ["AU", "https://www.servicesaustralia.gov.au/x", "https://centrelink.qualtrics.com/jfe"],
    ["CA", "https://www.td.com/x", "https://tdbank.qualtrics.com/jfe"],
    ["IE", "https://www.boi.com/x", "https://bankofireland.qualtrics.com/jfe"],
    ["GB", "https://www.gov.uk/x", "https://hmrc.qualtrics.com/jfe"],
    ["GB", "https://www.lloydsbank.com/x", "https://lloyds.wd3.myworkdayjobs.com/Careers"],
    ["GB", "https://www.lloydsbank.com/x", "https://lloyds.okta.com/"],
    ["GB", "https://www.lloydsbank.com/x", "https://lloyds.freshdesk.com/"],
    ["GB", "https://www.lloydsbank.com/x", "https://lloyds.service-now.com/"],
    ["GB", "https://www.lloydsbank.com/x", "https://lloyds.surveymonkey.com/r/1"],
  ])("accepts an organisation's other name at a service (%s: %s to %s)", (region, link, inside) => {
    expect(checkUrl(`${link}?returnUrl=${inside}`, undefined, region).score).toBeLessThan(20);
    // Not on a site of the scammer's own, or with a word added.
    const { hostname } = new URL(inside);
    const name = hostname.split(".")[0];
    expect(checkUrl(`${link}?returnUrl=https://${name}.evil.example/`, undefined, region).verdict).toBe("likely_scam");
    expect(checkUrl(`${link}?returnUrl=https://${hostname.replace(name, `${name}-help`)}/`, undefined, region).verdict).toBe("likely_scam");
    expect(checkUrl(`https://click.example/?returnUrl=${inside}`, undefined, region).verdict).toBe("likely_scam");
  });

  it.each([
    "paypal-login", "paypal-log-in", "paypal-signin", "paypal-sign-in", "paypal-verify", "paypal-secure", "paypal-security",
    "paypal-confirm", "paypal-validate", "paypal-unlock", "paypal-update", "paypal-refund", "paypal-rebate", "paypal-claim",
    "paypal-billing", "paypal-payment", "paypal-redelivery", "paypal-suspended", "securepaypal",
  ])("does not accept the name in %s.com", (label) => {
    const inside = `https://${label}.com/`;
    expect(checkUrl(`https://www.paypal.com/signin?returnUri=${inside}`, undefined, "AU").score).toBe(checkUrl(inside, undefined, "AU").score);
    expect(checkUrl(inside, undefined, "AU").verdict).toBe("likely_scam");
  });

  // Its name has two others' in it, and any address inside its link had it scored as a copy of both.
  it("does not take a listed site for a copy because of the address inside its link", () => {
    const post = "https://www.canadapost-postescanada.ca/login";
    expect(checkUrl(`${post}?returnUrl=https://shop.example/account`, undefined, "CA").score).toBeLessThan(20);
    expect(checkUrl(`${post}?returnUrl=https://secure-login.tk/`, undefined, "CA").score).toBe(
      checkUrl("https://secure-login.tk/", undefined, "CA").score,
    );
    expect(checkUrl("https://canadapost-postescanada.top/login", undefined, "CA").verdict).toBe("likely_scam");
  });

  it("does not accept the name when something else is wrong with the site", () => {
    expect(checkUrl("https://www.paypal.com/signin?returnUri=https://paypal-events.tk/", undefined, "AU").score).toBe(
      checkUrl("https://paypal-events.tk/", undefined, "AU").score,
    );
    expect(checkUrl("https://www.paypal.com/signin?returnUri=https://www.payppal.com/", undefined, "AU").score).toBe(
      checkUrl("https://www.payppal.com/", undefined, "AU").score,
    );
    expect(checkUrl("https://www.payppal.com/", undefined, "AU").score).toBeGreaterThanOrEqual(30);
  });

  it("accepts the name only from the company itself, not from a site that shares it", () => {
    const inside = "https://nab-events.com/";
    expect(checkUrl(`https://www.nab.co.nz/x?to=${inside}`, undefined, "AU").score).toBeGreaterThanOrEqual(
      checkUrl(inside, undefined, "AU").score,
    );
  });

  // Those say where the reader came from.
  it.each(["ref", "referer", "referrer", "utm_referrer", "utm_source"])("does not follow %s=", (param) => {
    const link = `https://www.abc.net.au/news/story?a=1&${param}=https%3A%2F%2Ft.co%2Fx`;
    expect(checkUrl(link, undefined, "AU").verdict).toBe("safe");
    expect(checkUrl(link.replace(param, "goto"), undefined, "AU").score).toBe(40);
    expect(checkUrl(`${link}&goto=https://secure-login.tk/`, undefined, "AU").score).toBeGreaterThanOrEqual(30);
    expect(checkUrl(`https://www.google.com/url?q=${encodeURIComponent(link)}`, undefined, "AU").verdict).toBe("safe");
    expect(checkUrl(`${link}&${param}=https://t.co/y`, undefined, "AU").verdict).toBe("safe");
  });

  it("does not trust the real site when it returns to a listed malicious one", () => {
    const blocklist = { has: (host: string) => host === "ordinary.example" };
    const text = "Your myGov code is 123456. https://my.gov.au/x?returnUrl=https://ordinary.example/";
    expect(checkSms(text, blocklist, "AU").score).toBeGreaterThan(checkSms(text, undefined, "AU").score + 20);
  });

  it("accepts a company's tracking link to its own site", () => {
    const mail = (link: string) =>
      `From: Amazon <shipment-tracking@amazon.com.au>\nSubject: Your order has been dispatched\n\nHello, your Amazon order has been dispatched. Track it: ${link}`;
    const score = (link: string) => checkEmail(mail(link), undefined, "AU").score;
    expect(score("https://www.amazon.com.au/gp/r.html?C=A&K=B&U=https%3A%2F%2Fwww.amazon.com.au%2Fgp%2Fcss&H=C")).toBe(
      score("https://www.amazon.com.au/gp/css"),
    );
  });

  it("copes with thousands of layers and of sites", () => {
    let nested = BAD;
    for (let i = 0; i < 5000; i++) nested = `https://a${i}.example/?u=${nested}`;
    const wide = Array.from({ length: 5000 }, (_, i) => `a=https://b${i}.example/`).join("&");
    expect(checkUrl(nested, undefined, "AU").verdict).toBe("likely_scam");
    expect(checkUrl(`https://a.example/?${wide}&a=${BAD}`, undefined, "AU").verdict).toBe("likely_scam");
  });
});

describe("a link wrapped by a mail filter", () => {
  it.each([
    ["Outlook, copied from the source", safeLink(BAD).replace("?url=", "?a=1&amp;url=")],
    ["Barracuda", `https://linkprotect.cudasvc.com/url?a=${encodeURIComponent(BAD)}&c=E,1,x`],
  ])("reads through %s", (_, link) => {
    const result = checkUrl(link, undefined, "AU");
    expect(result.verdict).toBe("likely_scam");
    expect(result.flags.join("\n")).toMatch(/An email security service changed this link/);
  });

  it.each([
    ["a bank alert", "https://www.westpac.com.au/help", (l: string) => `Westpac: a new payee was added. If this wasn't you, see ${l}`],
    ["Australia Post", "https://auspost.com.au/track/1", (l: string) => `Australia Post: track your parcel at ${l}`],
    ["Amazon", "https://www.amazon.com.au/orders", (l: string) => `From: Amazon <no-reply@amazon.com.au>\nSubject: Your order\n\nThanks for your Amazon order. See it at ${l}`],
    ["GitHub", "https://github.com/reset/1", (l: string) => `From: GitHub <noreply@github.com>\nSubject: Reset your password\n\nYou asked to reset your password. Use this link: ${l}`],
  ])("scores genuine %s mail the same as unwrapped", async (_, link, message) => {
    const score = async (text: string) => (await analyzeContent(text, undefined, "AU")).find((c) => c.kind !== "url")?.result.score;
    expect(await score(message(safeLink(link)))).toBe(await score(message(link)));
  });

  it.each([
    ["a filter's link", (l: string) => safeLink(l)],
    ["a redirect", (l: string) => `https://www.google.com/url?q=${encodeURIComponent(l)}&sa=D`],
  ])("expands a short link inside %s, or says it could not", async (name, wrap) => {
    const wrapped = `See ${wrap(`https://bit.ly/${name.length}`)}`;
    expect((await cards(wrapped))[0].result.flags).toContain(UNEXPANDED_SHORTENER_NOTE);
    const fetcher = async () => ({ headers: { get: () => BAD } });
    expect((await cards(wrapped, { fetcher }))[0].result.verdict).toBe("likely_scam");
  });
});

it("asks a shortener for the code itself, not the filter's version of it", async () => {
  const asked: string[] = [];
  const fetcher = async (url: string) => {
    asked.push(url);
    return { headers: { get: () => BAD } };
  };
  await cards("See https://urldefense.com/v3/__https://bit.ly/v3code__;!!token$", { fetcher });
  expect(asked).toEqual(["https://bit.ly/v3code"]);
});

describe("short links written another way", () => {
  it.each(["Https://bit.ly/a1", "https://www.bit.ly/a2", "https://bit.ly./a3"])("expands %s", async (link) => {
    const fetcher = async () => ({ headers: { get: () => BAD } });
    expect((await cards(`See ${link}`, { fetcher }))[0].result.verdict).toBe("likely_scam");
  });
});

it.each(["https://bit.ly/a", "Https://bit.ly/a", "https://bit.ly./a", "bit.ly/a"])("knows %s is a short link", (link) => {
  expect(isShortened(link)).toBe(true);
});

describe("a bad link among harmless ones", () => {
  const harmless = (n: number) => Array.from({ length: n }, (_, i) => `https://a${i}.example/1`).join(" ");

  it.each([3, 12, 60])("shows it after %i others", async (n) => {
    expect(await worst(`${harmless(n)} ${BAD}`)).toBeGreaterThanOrEqual(45);
  });

  it("still shows at most three link cards", async () => {
    expect(await cards(harmless(12))).toHaveLength(3);
  });

  it("checks a second link on the same host when it forwards elsewhere", () => {
    const text = `See https://a.example/1 https://www.google.com/maps and https://www.google.com/url?q=${BAD}`;
    expect(checkSms(text, undefined, "AU").flags.join("\n")).toMatch(/that link looks suspicious/);
  });
});

it.each([
  ["https://www.anzacday.org.au/", "safe"],
  ["https://anzac.anzacride.example/", "safe"],
  ["https://anzaccount-login.com/", "likely_scam"],
  ["https://anzacademy-login.com/", "likely_scam"],
  ["https://anzaction-login.com/", "likely_scam"],
  ["https://anzacct-login.com/", "likely_scam"],
  ["https://anzaccess-login.com/", "likely_scam"],
  ["https://anzaccept-login.com/", "likely_scam"],
  ["https://anzactivate-login.com/", "likely_scam"],
  ["https://anzacc-login.com/", "likely_scam"],
  ["https://anzacc.example/", "likely_scam"],
  ["https://anzacard.example/", "likely_scam"],
  ["https://anzacards.example/", "likely_scam"],
  ["https://anzaccards.example/", "likely_scam"],
  ["https://anzaccredit.example/", "likely_scam"],
  ["https://anzacash.example/", "likely_scam"],
  ["https://anzaccottage.example/", "safe"],
  ["https://anzaccove.example/", "safe"],
  ["https://nationalanzaccentre.example/", "safe"],
  ["https://anzac-parade-dental.example/", "safe"],
  ["https://anzacsmemorial.example/", "safe"],
  ["https://anzac100.example/", "safe"],
  ["https://anzaccardservices.example/", "likely_scam"],
  ["https://anzaccustomercare.example/", "likely_scam"],
  ["https://anzacashback.example/", "likely_scam"],
  ["https://anzac-card-verify.com/", "likely_scam"],
  ["https://anzacday-login.com/", "likely_scam"],
  ["https://www.anzacterraceps.example/", "safe"],
  ["https://anzacavenuemedical.example/", "safe"],
  ["https://anzaccentenary.example/", "safe"],
  ["https://anzac-anz-login.com/", "likely_scam"],
])("tells Anzac from ANZ in %s", (link, verdict) => {
  expect(checkUrl(link, undefined, "AU").verdict).toBe(verdict);
});

describe("addresses without a scheme", () => {
  it.each([
    "Log in at amazon-login.com?id=3",
    "Log in at amazon-login.com:8443/id",
    "Log in at amazon-login.fr/id",
    "Log in at amazon-login.in/id",
    "Log in at amazonlogin.in/id",
    "Log in at amazonlogin.tk:8443 before Friday",
  ])("finds the link: %s", async (text) => {
    expect(await worst(text)).toBeGreaterThanOrEqual(45);
  });

  // A port means a host was meant, whatever follows it.
  it.each(["Claim at taxrefund.top:8080 before Friday", "Verify at secure.top:443 today", "Claim it.top:8080 now"])(
    "finds the port: %s",
    async (text) => {
      expect(await cards(text)).toHaveLength(1);
    },
  );

  it("finds a site whose name is all digits", async () => {
    expect(await cards("Pay your parking fine at 9.co/x")).toHaveLength(1);
    expect(checkSms("Westpac: a new payee was added. If this wasn't you, cancel at 9.co/x", undefined, "AU").score).toBe(30);
  });

  it.each([
    "You can log.in/out from any desk",
    "Want to do.it/not? Your call",
    "Did you see dev.io? it was good",
    "Send me the notes.fr file",
    "I finished at work.com:30 minutes early",
    "Now only 99.kr/month",
    "On the 5.th/6.th of May",
  ])("raises no card for prose: %s", async (text) => {
    expect(await cards(text)).toEqual([]);
  });
});

it("reads a host with a text-direction mark hidden in it", async () => {
  expect(await worst("See https://amazon-lo\u202Agin.tk/x")).toBe(await worst("See https://amazon-login.tk/x"));
  expect(await worst("See https://amazon-lo\u2067gin.tk/x")).toBe(await worst("See https://amazon-login.tk/x"));
});
