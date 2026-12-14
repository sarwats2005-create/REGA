"use client";

import { useCallback, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Expand, House, MapPin } from "lucide-react";
import { HomeView } from "@/components/map/HomeView";
import {
  accuracyTone,
  PinPicker,
  type PinChoice,
  type ServiceArea,
} from "@/components/map/PinPicker";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { setMyHome } from "@/lib/actions/home";
import type { ActionFail } from "@/lib/actions/result";
import { fieldError, useErrorText } from "@/lib/actions/use-error-text";
import type { LatLng } from "@/lib/map/cities";
import { normalizeDigits } from "@/lib/phone";

/**
 * The parent sets their home (owner rules 2026-12-13 and 2026-12-14): ONE pin for all their children, inside the
 * school's circle. The small map here only SHOWS the pin; it can be placed or moved only on the full-screen map
 * (PinPicker), which follows the phone's location live. Saving needs two confirmations: "Confirm this place" on
 * the full map, then "Yes, this is my home" here (the last step of the join link and of Change home location).
 * On the join link the PIN was just chosen, so it is passed in (`pin`); everywhere else the parent types it again.
 */
export function HomePinForm({
  area,
  initial,
  fallbackCenter,
  pin: knownPin,
  onSaved,
}: {
  area: ServiceArea | null;
  initial: LatLng | null;
  fallbackCenter: LatLng;
  pin?: string;
  onSaved: () => void;
}) {
  const t = useTranslations("myHome");
  const tm = useTranslations("map");
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  /** Set only by "Confirm this place" on the full map (the first confirmation). */
  const [chosen, setChosen] = useState<PinChoice | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const close = useCallback(() => setOpen(false), []);

  const shown = chosen?.point ?? initial;

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (!chosen) {
      setProblem({ ok: false, error: "locationInvalid", field: "home" });
      return;
    }
    const usePin = knownPin ?? pin;
    if (!/^\d{4}$/.test(usePin)) {
      setProblem({ ok: false, error: "pinInvalid", field: "pin" });
      return;
    }
    setBusy(true);
    try {
      const result = await setMyHome({
        lat: chosen.point.lat,
        lng: chosen.point.lng,
        pin: usePin,
      });
      if (result.ok) {
        onSaved();
        return;
      }
      setProblem(result);
    } catch {
      setProblem({ ok: false, error: "generic" });
    }
    setBusy(false);
  }

  const homeError = fieldError(problem, "home", errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form
      onSubmit={(event) => void save(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <ol className="flex list-decimal flex-col gap-1 ps-5 text-sm">
        <li>{t("step1")}</li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
      </ol>
      {/* Look only: the pin cannot be placed or moved here. */}
      {shown ? (
        <HomeView key={`${shown.lat},${shown.lng}`} home={shown} area={area} />
      ) : (
        <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-soft p-4 text-center">
          <MapPin aria-hidden className="size-7 text-muted" />
          <p className="text-sm text-muted">{t("noPinYet")}</p>
        </div>
      )}
      <p className="text-sm text-muted">
        {chosen ? t("chosenHint") : t("lockedHint")}
      </p>
      <Button
        variant={chosen ? "secondary" : "primary"}
        size="lg"
        block
        onClick={() => {
          setProblem(null);
          setOpen(true);
        }}
        icon={<Expand aria-hidden className="size-5" />}
      >
        {chosen ? t("changeOnMap") : t("openMap")}
      </Button>
      {area ? <p className="text-sm text-muted">{t("areaHint")}</p> : null}
      {homeError ? (
        <Notice tone="error">{chosen ? homeError : t("notConfirmed")}</Notice>
      ) : null}

      {chosen ? (
        // The last step: the second confirmation.
        <section
          aria-labelledby="home-confirm"
          className="flex flex-col gap-3 rounded-2xl border border-line p-4"
        >
          <h3 id="home-confirm" className="font-semibold">
            {t("confirmTitle")}
          </h3>
          <p className="text-sm">{t("confirmBody")}</p>
          {chosen.accuracy !== null ? (
            <p>
              <Pill tone={accuracyTone(chosen.accuracy)}>
                <bdi className="num">
                  {tm("accuracy", { meters: chosen.accuracy })}
                </bdi>
              </Pill>
            </p>
          ) : null}
          {knownPin === undefined ? (
            <Field
              label={t("pin")}
              hint={t("pinHint")}
              error={fieldError(problem, "pin", errorText)}
              ltr
              inputClassName="input-code"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={4}
              value={pin}
              onChange={(event) =>
                setPin(
                  normalizeDigits(event.target.value)
                    .replace(/\D/g, "")
                    .slice(0, 4),
                )
              }
            />
          ) : null}
          {general ? <Notice tone="error">{general}</Notice> : null}
          <Button
            type="submit"
            size="lg"
            block
            loading={busy}
            icon={<House aria-hidden className="size-5" />}
          >
            {busy ? t("saving") : t("confirmSave")}
          </Button>
        </section>
      ) : null}
      <p className="text-sm text-muted">{t("privacy")}</p>

      {/* On top of the whole page (outside any card or form), like other full-screen maps. */}
      {open
        ? createPortal(
            <PinPicker
              start={shown}
              fallbackCenter={shown ?? fallbackCenter}
              area={area}
              onClose={close}
              onConfirm={(choice) => {
                setChosen(choice);
                setProblem(null);
                setOpen(false);
              }}
            />,
            document.body,
          )
        : null}
    </form>
  );
}
