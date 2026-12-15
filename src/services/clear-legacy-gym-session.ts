localStorage.removeItem("memberToken");
for (const key of Object.keys(sessionStorage)) {
  if (key.startsWith("gymCheckoutToken:")) sessionStorage.removeItem(key);
}

if (!(Number(localStorage.getItem("gymSessionExpiresAt")) > Date.now())) {
  for (const key of ["gymSessionExpiresAt", "memberId", "memberName", "memberEmail", "memberType"]) {
    localStorage.removeItem(key);
  }
}
