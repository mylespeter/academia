"use client";

import { useEffect, useState } from "react";
import { BellRing, Share } from "lucide-react";
import { Modal } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { useUser } from "@/components/shell/app-shell";
import { currentSubscription, disablePush, enablePush, iosNeedsInstall, pushSupported, refreshPush } from "@/lib/push-client";

const KEY = (uid: string) => `push-ask:${uid}`;
const LATER_MS = 7 * 864e5;

/**
 * Première connexion (tableau de bord) : propose d'activer les notifications push sur cet appareil.
 * « Plus tard » : reproposé dans 7 jours. « Non merci » : plus jamais (réglable dans le profil).
 */
export function PushPrompt() {
  const me = useUser();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return;
    if (!pushSupported()) {
      // iPhone hors app installée : on explique comment faire (une seule fois)
      if (iosNeedsInstall() && !localStorage.getItem(KEY(me.id))) {
        setIos(true);
        setOpen(true);
      }
      return;
    }
    if (Notification.permission === "granted") {
      refreshPush();
      return;
    }
    if (Notification.permission === "denied") return;
    const v = localStorage.getItem(KEY(me.id));
    if (v === "never" || (v && Number(v) > Date.now())) return;
    const t = setTimeout(() => setOpen(true), 1200); // laisse d'abord la page s'afficher
    return () => clearTimeout(t);
  }, [me.id]);

  const close = (choice: "later" | "never") => {
    try {
      localStorage.setItem(KEY(me.id), choice === "never" ? "never" : String(Date.now() + LATER_MS));
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  const enable = async () => {
    setBusy(true);
    try {
      const ok = await enablePush();
      if (ok) {
        toast.success("Notifications activées", "Une notification d'essai vient d'être envoyée.");
        localStorage.setItem(KEY(me.id), "never");
        setOpen(false);
      } else {
        toast.warning("Notifications refusées", "Vous pourrez les autoriser plus tard dans les réglages du navigateur.");
        close("never");
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => close("later")}
      size="sm"
      title={ios ? "Notifications sur iPhone" : "Recevoir les notifications ?"}
      footer={
        ios ? (
          <Button variant="primary" onClick={() => close("never")}>
            Compris
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => close("never")}>
              Non merci
            </Button>
            <Button variant="outline" onClick={() => close("later")}>
              Plus tard
            </Button>
            <Button variant="primary" loading={busy} onClick={enable} icon={<BellRing className="h-4 w-4" />}>
              Activer
            </Button>
          </>
        )
      }
    >
      <div className="flex items-start gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
          {ios ? <Share className="h-6 w-6" /> : <BellRing className="h-6 w-6" />}
        </span>
        {ios ? (
          <p className="text-sm text-muted">
            Pour recevoir les notifications sur iPhone, ajoutez d&apos;abord Academia à l&apos;écran d&apos;accueil : bouton <b>Partager</b> de Safari, puis <b>« Sur l&apos;écran d&apos;accueil »</b>. Ouvrez ensuite Academia depuis cette icône.
          </p>
        ) : (
          <div className="text-sm text-muted">
            <p>Soyez prévenu sur ce téléphone ou cet ordinateur, même quand Academia est fermée :</p>
            <ul className="mt-2 list-inside list-disc space-y-0.5">
              <li>nouvelles cotes et copies corrigées ;</li>
              <li>tests, formulaires et documents publiés ;</li>
              <li>convocations et mots de votre groupe.</li>
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Profil : activer / désactiver les notifications push sur cet appareil. */
export function PushToggle() {
  const toast = useToast();
  const [state, setState] = useState<"loading" | "on" | "off" | "unsupported" | "denied" | "ios">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return setState("unsupported");
    if (!pushSupported()) return setState(iosNeedsInstall() ? "ios" : "unsupported");
    if (Notification.permission === "denied") return setState("denied");
    currentSubscription()
      .then((s) => setState(s && Notification.permission === "granted" ? "on" : "off"))
      .catch(() => setState("off"));
  }, []);

  const toggle = async (v: boolean) => {
    setBusy(true);
    try {
      if (v) {
        const ok = await enablePush();
        setState(ok ? "on" : Notification.permission === "denied" ? "denied" : "off");
        if (ok) toast.success("Notifications activées sur cet appareil");
      } else {
        await disablePush();
        setState("off");
        toast.info("Notifications désactivées sur cet appareil");
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const hint =
    state === "unsupported"
      ? "Non disponible sur ce navigateur."
      : state === "denied"
        ? "Bloquées dans les réglages du navigateur : autorisez les notifications pour ce site."
        : state === "ios"
          ? "Sur iPhone : ajoutez Academia à l'écran d'accueil, puis ouvrez-la depuis l'icône."
          : "Nouvelles cotes, tests, convocations… même quand l'app est fermée.";

  return (
    <Switch
      checked={state === "on"}
      disabled={busy || state === "loading" || state === "unsupported" || state === "denied" || state === "ios"}
      onChange={toggle}
      label="Notifications push sur cet appareil"
      description={hint}
    />
  );
}
