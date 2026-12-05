import { useEffect, useState } from "react";
import { Check, Copy, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import {
  fetchSupportContactOverride,
  SupportContactOverride,
} from "../services/supportSettings";

const OFFLINE_CONTACT = {
  companyName: "King Of King Software and Solutions",
  phone: "+91 84280 44555",
  whatsappNumber: "918428044555",
  email: "kingofking.software@gmail.com",
  address: "4/421/4, Velliyampalayam, Koduvai, Tirupur - Dt, Tamil Nadu, India – 638660",
};

interface SupportContactCardProps {
  softwareName: string;
  version: string;
  overrideConfig?: SupportContactOverride | null;
  whatsappLabel?: string;
  whatsappMessage?: string;
}

export function SupportContactCard({
  softwareName,
  version,
  overrideConfig,
  whatsappLabel = "Chat on WhatsApp Support",
  whatsappMessage,
}: SupportContactCardProps) {
  const [remoteOverride, setRemoteOverride] = useState<SupportContactOverride | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState("");

  useEffect(() => {
    if (overrideConfig !== undefined) return;

    let active = true;
    fetchSupportContactOverride()
      .then((config) => {
        if (active) setRemoteOverride(config);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setSettingsError(
          error instanceof Error ? error.message : "Could not load online support settings."
        );
      });

    return () => {
      active = false;
    };
  }, [overrideConfig]);

  const contact = {
    ...OFFLINE_CONTACT,
    ...(remoteOverride || {}),
    ...(overrideConfig || {}),
  };
  const activeOverride = overrideConfig === undefined ? remoteOverride : overrideConfig;
  const phoneHref = `tel:${contact.phone.replace(/[^\d+]/g, "")}`;
  const whatsappNumber =
    activeOverride?.whatsappNumber || (activeOverride?.phone ? contact.phone : contact.whatsappNumber);
  const whatsappDigits = whatsappNumber.replace(/\D/g, "");
  const encodedMessage = encodeURIComponent(
    whatsappMessage || `Hello, I need support for ${softwareName}.`
  );
  const whatsappHref = `https://wa.me/${whatsappDigits}?text=${encodedMessage}`;

  const copyContactDetails = async () => {
    const details = [
      contact.companyName,
      `Software: ${softwareName} v${version}`,
      `Phone / WhatsApp: ${contact.phone}`,
      `WhatsApp: ${whatsappNumber}`,
      `Email: ${contact.email}`,
      `Address: ${contact.address}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(details);
      setCopyMessage("Contact details copied.");
    } catch {
      setCopyMessage("Copy failed. Check clipboard permissions and try again.");
    }
  };

  return (
    <section className="rounded-2xl border border-cyan-400/30 bg-slate-950/60 p-5 text-white shadow-xl shadow-cyan-950/20 backdrop-blur-xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white">Contact Us</h3>
          <p className="mt-1 text-xs text-slate-400">{softwareName}</p>
        </div>
        <span className="rounded-full border border-cyan-300/30 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
          v{version}
        </span>
      </div>

      <div className="space-y-3">
        <p className="text-base font-extrabold text-cyan-100">{contact.companyName}</p>
        <a
          href={phoneHref}
          className="flex w-fit items-center gap-2 text-sm text-slate-200 transition hover:text-cyan-200"
        >
          <Phone size={15} aria-hidden="true" className="shrink-0 text-cyan-300" />
          <span>Phone / WhatsApp: {contact.phone}</span>
        </a>
        <a
          href={`mailto:${contact.email}`}
          className="flex w-fit items-center gap-2 text-sm text-slate-200 transition hover:text-cyan-200"
        >
          <Mail size={15} aria-hidden="true" className="shrink-0 text-cyan-300" />
          <span className="break-all">{contact.email}</span>
        </a>
        <p className="flex items-start gap-2 text-sm leading-relaxed text-slate-300">
          <MapPin size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-cyan-300" />
          <span>{contact.address}</span>
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copyContactDetails}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          {copyMessage === "Contact details copied." ? (
            <Check size={15} aria-hidden="true" />
          ) : (
            <Copy size={15} aria-hidden="true" />
          )}
          Copy Contact Details
        </button>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-emerald-300/30 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
        >
          <MessageCircle size={15} aria-hidden="true" />
          {whatsappLabel}
        </a>
      </div>

      {copyMessage && (
        <p
          className={`mt-2 text-xs ${
            copyMessage.startsWith("Copy failed") ? "text-rose-300" : "text-cyan-200"
          }`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {copyMessage}
        </p>
      )}
      {settingsError && (
        <p className="mt-3 text-[11px] text-amber-200" role="status">
          Online support settings unavailable; showing offline defaults. {settingsError}
        </p>
      )}
    </section>
  );
}
