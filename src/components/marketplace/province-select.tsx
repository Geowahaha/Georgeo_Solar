import { PROVINCES } from "@/lib/marketplace/config";

type Props = React.SelectHTMLAttributes<HTMLSelectElement> & { locale: string; placeholder?: string };

/** Native <select> of the 77 provinces; value is always the Thai name. */
export function ProvinceSelect({ locale, placeholder, ...rest }: Props) {
  return (
    <select {...rest}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {PROVINCES.map((p) => (
        <option key={p.th} value={p.th}>
          {locale === "en" ? p.en : p.th}
        </option>
      ))}
    </select>
  );
}
