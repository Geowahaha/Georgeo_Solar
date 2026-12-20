import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { BusinessInquiryForm } from "@/components/marketplace/business-inquiry-form";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { Link } from "@/i18n/navigation";
import { BUSINESS_ESTIMATE, cleanRef } from "@/lib/marketplace/business";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ ref?: string | string[] }> };

const text = (locale: string) =>
  locale === "en"
    ? {
        metaTitle: "Rooftop solar for factories and businesses",
        metaDescription: "Free assessment for factories, warehouses, hotels, schools and shops. Tell us your monthly bill and JDSOLAR matches you with verified installers.",
        badge: "For businesses",
        h1: "Cut your daytime power bill with rooftop solar",
        lead: "Factories, warehouses, hotels, schools and shops use most of their power while the sun is up. Tell us your monthly bill and we size a system and match you with installers we have verified.",
        points: [
          ["Free assessment", "We call back within one working day and ask for a recent bill to size the system properly."],
          ["Verified installers", "We only match you with installers whose company papers and engineering licence we have checked."],
          ["Compare before you sign", "You get proposals to compare. Nothing is charged for the assessment."],
        ],
        note: "The household subsidy of 75,000 THB is for homes. Business systems are assessed and priced case by case.",
        form: {
          company: "Company or organisation", contactName: "Contact person", phone: "Phone", phoneHint: "Office or mobile number", email: "E-mail",
          province: "Province", choose: "Choose a province", segment: "Type of site", monthlyBill: "Average monthly electricity bill (THB)", billHint: "e.g. 150,000",
          roofSqm: "Usable roof area (sq m)", message: "Anything we should know", messageHint: "Working hours, roof type, when you want it installed",
          submit: "Request a free assessment", sending: "Sending...", optional: "optional",
          consent: "We use these details only to contact you about this request and to pass it to installers you choose to talk to.",
          doneTitle: "Request received", doneBody: "Our team will call you back within one working day.", doneEst: "Rough system size from your bill:",
          doneNote: `Estimate only, assuming ${Math.round(BUSINESS_ESTIMATE.daytimeShare * 100)}% daytime use at ${BUSINESS_ESTIMATE.tariffThb} THB per unit. The real size depends on your load profile and roof.`,
          errInvalid: "Please check the highlighted fields.", errUnavailable: "This form is not open yet. Please try again later.", errFailed: "We could not save your request. Please try again.",
        },
      }
    : {
        metaTitle: "โซลาร์รูฟท็อปสำหรับโรงงานและธุรกิจ ประเมินฟรี",
        metaDescription: "ประเมินฟรีสำหรับโรงงาน โกดัง โรงแรม โรงเรียน และร้านค้า บอกค่าไฟต่อเดือน JDSOLAR จับคู่ช่างติดตั้งที่ผ่านการยืนยันให้",
        badge: "สำหรับธุรกิจ",
        h1: "ลดค่าไฟกลางวันของธุรกิจด้วยโซลาร์รูฟท็อป",
        lead: "โรงงาน โกดัง โรงแรม โรงเรียน และร้านค้า ใช้ไฟส่วนใหญ่ในเวลากลางวัน บอกค่าไฟต่อเดือนของคุณ เราประเมินขนาดระบบและจับคู่กับช่างติดตั้งที่เราตรวจสอบแล้ว",
        points: [
          ["ประเมินฟรี", "ทีมงานโทรกลับภายในหนึ่งวันทำการ และขอบิลค่าไฟล่าสุดเพื่อคำนวณขนาดระบบให้ถูกต้อง"],
          ["ช่างที่ผ่านการยืนยัน", "เราจับคู่ให้เฉพาะผู้ติดตั้งที่ผ่านการตรวจเอกสารบริษัทและใบอนุญาตวิศวกรจากเราแล้ว"],
          ["เปรียบเทียบก่อนตัดสินใจ", "คุณได้ข้อเสนอมาเปรียบเทียบ การประเมินไม่มีค่าใช้จ่าย"],
        ],
        note: "เงินอุดหนุนรัฐ 75,000 บาทเป็นของบ้านพักอาศัย ระบบสำหรับธุรกิจประเมินและเสนอราคาเป็นรายกรณี",
        form: {
          company: "ชื่อบริษัทหรือองค์กร", contactName: "ชื่อผู้ติดต่อ", phone: "เบอร์โทร", phoneHint: "เบอร์สำนักงานหรือมือถือ", email: "อีเมล",
          province: "จังหวัด", choose: "เลือกจังหวัด", segment: "ประเภทสถานที่", monthlyBill: "ค่าไฟเฉลี่ยต่อเดือน (บาท)", billHint: "เช่น 150,000",
          roofSqm: "พื้นที่หลังคาที่ใช้ได้ (ตร.ม.)", message: "รายละเอียดเพิ่มเติม", messageHint: "เวลาทำงาน ชนิดหลังคา ต้องการติดตั้งเมื่อไร",
          submit: "ขอประเมินฟรี", sending: "กำลังส่ง...", optional: "ไม่บังคับ",
          consent: "เราใช้ข้อมูลนี้เพื่อติดต่อกลับเรื่องคำขอนี้ และส่งต่อให้ช่างติดตั้งที่คุณเลือกคุยด้วยเท่านั้น",
          doneTitle: "ได้รับคำขอแล้ว", doneBody: "ทีมงานจะโทรกลับภายในหนึ่งวันทำการ", doneEst: "ขนาดระบบโดยประมาณจากค่าไฟของคุณ:",
          doneNote: `เป็นการประมาณเบื้องต้น โดยสมมติว่าใช้ไฟกลางวัน ${Math.round(BUSINESS_ESTIMATE.daytimeShare * 100)}% ที่ค่าไฟ ${BUSINESS_ESTIMATE.tariffThb} บาทต่อหน่วย ขนาดจริงขึ้นกับการใช้ไฟและหลังคา`,
          errInvalid: "กรุณาตรวจช่องที่ขึ้นขอบแดง", errUnavailable: "แบบฟอร์มยังไม่เปิดใช้ กรุณาลองใหม่ภายหลัง", errFailed: "บันทึกคำขอไม่สำเร็จ กรุณาลองอีกครั้ง",
        },
      };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const c = text(locale);
  return { title: c.metaTitle, description: c.metaDescription, alternates: { canonical: locale === "en" ? "/en/business" : "/business" } };
}

export default async function BusinessPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const c = text(locale);
  const sourceRef = cleanRef(Array.isArray(sp.ref) ? sp.ref[0] : sp.ref);
  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-10 px-4 pt-28 pb-16 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
        <section>
          <span className="inline-block rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">{c.badge}</span>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">{c.h1}</h1>
          <p className="mt-4 text-lg text-neutral-300">{c.lead}</p>
          <ul className="mt-8 space-y-5">
            {c.points.map(([t, d]) => (
              <li key={t} className="border-l-2 border-amber-400/60 pl-4">
                <p className="font-semibold">{t}</p>
                <p className="mt-1 text-sm text-neutral-400">{d}</p>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-sm text-neutral-500">{c.note}</p>
          <p className="mt-4 text-sm">
            <Link href="/projects" className="text-amber-300 underline-offset-4 hover:underline">
              {locale === "en" ? "See completed projects" : "ดูผลงานติดตั้งที่ผ่านมา"}
            </Link>
          </p>
        </section>
        <section>
          <BusinessInquiryForm locale={locale} copy={c.form} sourceRef={sourceRef} />
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
