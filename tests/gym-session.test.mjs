import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker.js";

const origin = "https://arena.example";
const memberId = "46a6106a-aef1-41a4-8f93-be87c345b00e";
const token = "header.payload.signature";

function call(route, method = "GET", headers = {}, body) {
  const request = new Request(origin + "/arena-session/" + route, { method, headers, body });
  return worker.fetch(request, { ARENA_API_URL: "https://api.example/api/" });
}

test("gym session proxy keeps tokens in cookies and restricts forwarded requests", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async () => Response.json({ memberId, token }));

  const login = await call("login", "POST", { Origin: origin }, "{}");
  assert.equal(login.status, 200);
  assert.equal((await login.json()).token, undefined);
  const cookies = login.headers.getSetCookie();
  assert.match(cookies[0], /^__Host-arena-gym=header\.payload\.signature; Path=\/; Secure; HttpOnly; SameSite=Strict/);

  const checkout = await call("checkout-login", "POST", { Origin: origin }, "{}");
  const checkoutCookie = checkout.headers.getSetCookie()[0].split(";")[0];
  assert.match(checkoutCookie, /^__Host-arena-gym-checkout=/);

  const signInCookie = cookies[0].split(";")[0];
  const authenticated = await call("gym/members/" + memberId, "GET", { Cookie: signInCookie });
  assert.equal(authenticated.status, 200);
  const [url, options] = upstream.mock.calls.at(-1).arguments;
  assert.equal(url.href, "https://api.example/api/gym/members/" + memberId);
  assert.equal(options.headers.get("Authorization"), "Bearer " + token);

  const payment = await call("payments/create", "POST", {
    Origin: origin, Cookie: checkoutCookie, "X-Arena-Member": memberId,
  }, "{}");
  assert.equal(payment.status, 200);
  assert.equal(upstream.mock.calls.at(-1).arguments[1].headers.get("Authorization"), "Bearer " + token);

  assert.equal((await call("payments/create", "POST", { Origin: "https://other.example" }, "{}")).status, 403);
  assert.equal((await call("gym/members")).status, 404);
  assert.equal((await call("gym/members/" + memberId)).status, 401);
  assert.equal(upstream.mock.callCount(), 4);

  const logout = await call("logout", "POST", { Origin: origin });
  assert.equal(logout.status, 204);
  assert.equal(logout.headers.getSetCookie().filter(value => value.endsWith("Max-Age=0")).length, 2);
});

test("the Worker delegates regular site requests to the static assets binding", async () => {
  const request = new Request(origin + "/gym");
  const response = await worker.fetch(request, {
    ASSETS: {
      fetch(assetRequest) {
        assert.equal(assetRequest, request);
        return new Response("site");
      },
    },
  });
  assert.equal(await response.text(), "site");
});
