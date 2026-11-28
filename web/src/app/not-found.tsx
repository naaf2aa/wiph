import Link from "next/link";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const t = await getT("public");
  return (
    <div className="not-found">
      <h1>{t("notFound.pageNotFound")}</h1>
      <p className="hint" style={{ margin: 0 }}>{t("notFound.theAddressMayHave")}</p>
      <Link className="btn" href="/">{t("notFound.goToLatestPosts")}</Link>
    </div>
  );
}
