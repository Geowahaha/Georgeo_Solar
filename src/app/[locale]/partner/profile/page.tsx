import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { deletePhotoAction } from "@/actions/marketplace";
import { InstallerForm } from "@/components/marketplace/installer-form";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { getMyInstaller, marketDb, publicImageUrl } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

export default async function PartnerProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market.join");
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) redirect({ href: "/partner/join", locale });
  const inst = me!.installer!;
  const { data: photos } = await db!
    .from("installer_photos")
    .select("id, storage_path")
    .eq("installer_id", inst.id)
    .order("created_at", { ascending: false });

  return (
    <>
      <PartnerNav installer={inst} active="profile" />
      {photos && photos.length > 0 ? (
        <div className="mb-6 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {photos.map((p) => (
            <div key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={publicImageUrl(p.storage_path) ?? ""} alt="" className="aspect-square w-full rounded-lg object-cover" />
              <form action={deletePhotoAction} className="absolute top-1 right-1">
                <input type="hidden" name="photoId" value={p.id} />
                <button type="submit" className="rounded bg-black/70 px-2 py-0.5 text-xs text-white hover:bg-red-600">
                  {t("removePhoto")}
                </button>
              </form>
            </div>
          ))}
        </div>
      ) : null}
      <InstallerForm mode="edit" installer={inst} />
    </>
  );
}
