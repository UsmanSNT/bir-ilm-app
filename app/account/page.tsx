import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Hisob — Bir Ilm",
};

export default async function AccountPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="account-title">
        <p className="eyebrow">HISOB</p>
        <h1 id="account-title">{user.name}</h1>
        {user.email && <p className="auth-lead">{user.email}</p>}
        <div className="auth-actions">
          <Link className="auth-provider" href="/">Ilovaga qaytish</Link>
          <form action="/api/auth/logout" method="post">
            <button className="auth-text-button" type="submit">Chiqish</button>
          </form>
        </div>
      </section>
    </main>
  );
}
