import Link from "next/link";

export default function Home() {
  return (
    <main style={{ padding: "2rem" }}>
      <p>
        Смотри список компаний на <Link href="/companies">/companies</Link>
      </p>
    </main>
  );
}
