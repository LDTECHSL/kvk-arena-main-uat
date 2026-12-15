const apiDefault = "https://api-kvkarena.premiumasp.net/api/";
const sessionCookie = "__Host-arena-gym";
const checkoutCookie = "__Host-arena-gym-checkout";
const guid = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
const routes = new Map(Object.entries({
  GET: new RegExp(`^(?:gym/(?:members|trainers)/${guid}|payments/status/[A-Za-z0-9_-]+)$`),
  POST: /^(?:gym\/trainers|payments\/(?:create|reverse))$/,
  PUT: new RegExp(`^gym/(?:members/(?:${guid}|change-password)|trainers/${guid})$`),
}));

function cookie(name, value, lifetime) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${lifetime}`;
}

function readCookie(request, name) {
  const prefix = name + "=";
  return request.headers.get("Cookie")?.split(/;\s*/).find(value => value.startsWith(prefix))?.slice(prefix.length);
}

function json(data, status, cookies = []) {
  const headers = new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(data === null ? null : JSON.stringify(data), { status, headers });
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const prefix = "/arena-session/";
    if (!url.pathname.startsWith(prefix)) return env.ASSETS.fetch(request);
    return handleGymSession(request, env, url, url.pathname.slice(prefix.length));
  },
};

async function handleGymSession(request, env, url, route) {
  const method = request.method;
  if (method !== "GET" && request.headers.get("Origin") !== url.origin) {
    return json({ message: "Invalid request origin." }, 403);
  }
  if (method === "POST" && route === "logout") {
    return json(null, 204, [cookie(sessionCookie, "", 0), cookie(checkoutCookie, "", 0)]);
  }

  const login = method === "POST" && (route === "login" || route === "checkout-login");
  if (!login && !routes.get(method)?.test(route)) return json({ message: "Route not found." }, 404);

  const headers = new Headers({ Accept: "application/json" });
  const contentType = request.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  if (!login) {
    const checkout = route.startsWith("payments/") && readCookie(request, checkoutCookie);
    const requestedMember = request.headers.get("X-Arena-Member")?.toLowerCase();
    const token = checkout && requestedMember && checkout.startsWith(requestedMember + ":")
      ? checkout.slice(requestedMember.length + 1)
      : readCookie(request, sessionCookie);
    if (!token) return json({ message: "Sign in to your Gym account." }, 401);
    headers.set("Authorization", `Bearer ${token}`);
  }

  try {
    const target = new URL(login ? "gym/members/login" : route, env.ARENA_API_URL || apiDefault);
    if (!login) target.search = url.search;
    const upstream = await fetch(target, { method, headers, body: request.body, redirect: "manual" });
    if (upstream.status >= 300 && upstream.status < 400) return json({ message: "Unexpected API response." }, 502);
    if (login) {
      if (!upstream.ok) return json({ message: "Unable to sign in." }, upstream.status);
      const { token, ...account } = await upstream.json();
      if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token ?? "") || !new RegExp(`^${guid}$`).test(account.memberId)) {
        return json({ message: "Invalid sign-in response." }, 502);
      }
      const lifetime = 8 * 60 * 60;
      const cookies = route === "checkout-login"
        ? [cookie(checkoutCookie, `${account.memberId.toLowerCase()}:${token}`, lifetime)]
        : [cookie(sessionCookie, token, lifetime), cookie(checkoutCookie, "", 0)];
      return json({ ...account, sessionExpiresAt: Date.now() + lifetime * 1000 }, 200, cookies);
    }

    const responseHeaders = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    const responseType = upstream.headers.get("Content-Type");
    if (!/^application\/(?:json|problem\+json)(?:;|$)/i.test(responseType ?? "")) {
      if (!upstream.ok) return json({ message: "Gym request failed." }, upstream.status);
      if (!upstream.body || (await upstream.text()) === "") return json(null, upstream.status);
      return json({ message: "Unexpected API response." }, 502);
    }
    if (responseType) responseHeaders.set("Content-Type", responseType);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return json({ message: "Gym service unavailable." }, 502);
  }
}
