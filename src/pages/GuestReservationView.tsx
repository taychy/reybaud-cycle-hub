import { useEffect, useRef, useState } from "react";
import { deudaExigibleReserva, isReservaSinDeuda } from "@/lib/reservationRefunds";
import { useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, MapPin, Calendar, CheckCircle, AlertCircle, Upload, Copy, Map, ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import EventRoadbook from "@/components/reservation/EventRoadbook";
import { toast } from "@/hooks/use-toast";
import TripNativePaymentStatus from "@/components/reservation/TripNativePaymentStatus";
import TripCampPrep from "@/components/reservation/TripCampPrep";
import TripConsumerRequestControls from "@/components/reservation/TripConsumerRequestControls";
import { isSanLuisEvent } from "@/lib/sanLuisPreRegistration";
import { useTripNativeFlow, useTripMpEnabled } from "@/hooks/useTripNativeFlow";
import { EVENTOS_TRANSFER_INFO } from "@/lib/contactInfo";
import {
  RIMINI_ID,
  hasRiminiBalance,
  RiminiPaymentDetails,
  RiminiWithdrawal,
} from "@/components/event/EventPaymentPolicyNotice";

function TransferInstructions({ eventId, children }: { eventId: string; children: React.ReactNode }) {
  return eventId === RIMINI_ID ? <RiminiPaymentDetails>{children}</RiminiPaymentDetails> : <>{children}</>;
}

const copyText = async (val: string, label: string) => {
  try {
    await navigator.clipboard.writeText(val);
    toast({ title: `${label} copiado` });
  } catch {
    toast({ title: "No se pudo copiar", variant: "destructive" });
  }
};

interface GuestData {
  participant: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
    telefono: string | null;
    documento: string | null;
  };
  reservations: Array<{
    id: string;
    event_id: string;
    reservation_status: string;
    payment_status: string;
    amount_total: number;
    amount_paid: number;
    balance_due: number;
    currency_snapshot: string;
    package_nombre_snapshot: string;
    next_due_date: string | null;
    created_at: string;
    last_proof_uploaded_at: string | null;
    event: {
      id: string;
      title: string;
      date: string | null;
      end_date: string | null;
      image_url: string | null;
      location: string | null;
      short_description: string | null;
    } | null;
    installments: Array<{
      id: string;
      numero: number;
      monto: number;
      monto_pagado: number;
      fecha_vencimiento: string | null;
      estado: string;
    }>;
  }>;
}

const fmtMoney = (n: number, cur: string) => {
  const sym = cur === "USD" ? "USD " : cur === "EUR" ? "EUR " : "$";
  return `${sym}${Number(n || 0).toLocaleString("es-AR")}`;
};

const fmtDate = (iso: string | null) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("T")[0].split("-").map(Number);
  if (!y) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
};

const statusBadge = (r: GuestData["reservations"][0]) => {
  if (r.reservation_status === "confirmada" || r.payment_status === "pagado") {
    return (
      <Badge className="bg-emerald-600/20 text-emerald-400 border-emerald-600/30">
        <CheckCircle className="w-3 h-3 mr-1" /> Confirmada
      </Badge>
    );
  }
  if (r.reservation_status === "pendiente_verificacion") {
    return (
      <Badge className="bg-amber-600/20 text-amber-400 border-amber-600/30">
        <AlertCircle className="w-3 h-3 mr-1" /> Verificando transferencia
      </Badge>
    );
  }
  if (r.reservation_status === "pendiente_pago") {
    return <Badge className="bg-blue-600/20 text-blue-400 border-blue-600/30">Pendiente de pago</Badge>;
  }
  if (r.reservation_status === "cancelada") {
    return <Badge variant="destructive">Cancelada</Badge>;
  }
  return <Badge>{r.reservation_status}</Badge>;
};

/** Muestra el Roadbook dentro de la reserva privada solo cuando hay programa cargado. */
const ReservationRoadbook = ({ eventId }: { eventId: string }) => {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setAvailable(false);
    setOpen(false);
    supabase
      .from("events")
      .select("roadbook")
      .eq("id", eventId)
      .maybeSingle()
      .then(({ data }) => {
        const raw = (data as any)?.roadbook;
        const hasContent = Boolean(
          raw?.intro || (Array.isArray(raw?.dias) && raw.dias.some((d: any) => d.titulo || d.fecha)),
        );
        if (active) setAvailable(hasContent);
      });
    return () => {
      active = false;
    };
  }, [eventId]);

  if (!available) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="pt-2">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="outline" className="w-full justify-between" aria-expanded={open}>
          <span className="flex items-center gap-2">
            <Map className="w-4 h-4" /> Ver programa y recorridos
          </span>
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">{open && <EventRoadbook eventId={eventId} />}</CollapsibleContent>
    </Collapsible>
  );
};

export default function GuestReservationView() {
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const paymentStatus = searchParams.get("status");
  const [data, setData] = useState<GuestData | null>(null);
  // Full and Mini share one capacity group, so one server answer covers both. Unknown stays closed.
  const sanLuisNative = useTripNativeFlow(data?.reservations.find((x) => isSanLuisEvent(x.event_id))?.event_id ?? null);
  const paymentsClosed = (eventId: string) => isSanLuisEvent(eventId) && sanLuisNative !== true;
  const sanLuisMp = useTripMpEnabled(data?.reservations.find((x) => isSanLuisEvent(x.event_id))?.event_id ?? null);
  const [mpPaying, setMpPaying] = useState<string | null>(null);
  const [mpError, setMpError] = useState("");
  // Mercado Pago on the private link: the server re-checks this link's token against the reservation.
  const payWithMp = async (reservationId: string, installment: number) => {
    if (mpPaying || !token) return;
    setMpPaying(reservationId);
    setMpError("");
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-event-mp-preference`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        body: JSON.stringify({ reservation_id: reservationId, installment_number: installment, access_token: token }),
      });
      const body = await res.json();
      if (!res.ok || !body?.init_point)
        throw new Error(body?.error || "No pudimos abrir Mercado Pago. Intentá nuevamente o pagá por transferencia.");
      window.location.href = body.init_point;
    } catch (e) {
      setMpError(e instanceof Error ? e.message : "No pudimos abrir Mercado Pago.");
      setMpPaying(null);
    }
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  useEffect(() => {
    document.title = "Mi reserva · Reybaud";
  }, []);

  const load = async () => {
    if (!token) return;
    setLoading(true);
    const { data: res, error: err } = await supabase.rpc("get_guest_reservation_by_token", { _token: token });
    if (err) {
      setError("No pudimos cargar tu reserva.");
      setLoading(false);
      return;
    }
    if (!res) {
      setError("El enlace no es válido o expiró.");
      setLoading(false);
      return;
    }
    setData(res as unknown as GuestData);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [token]);

  const onUpload = async (reservationId: string, balanceDue: number) => {
    const input = fileRefs.current[reservationId];
    const file = input?.files?.[0];
    if (!file || !token) {
      toast({ title: "Seleccioná un archivo primero", variant: "destructive" });
      return;
    }
    const rawAmount = amounts[reservationId];
    const amount = Number(rawAmount);
    if (!rawAmount || !Number.isFinite(amount) || amount <= 0) {
      toast({ title: "Ingresá el monto transferido", variant: "destructive" });
      return;
    }
    if (amount > balanceDue + 0.01) {
      toast({ title: "El monto supera el saldo pendiente", variant: "destructive" });
      return;
    }
    setUploadingId(reservationId);
    try {
      const fd = new FormData();
      fd.append("reservation_id", reservationId);
      fd.append("token", token);
      fd.append("file", file);
      fd.append("amount", String(amount));
      const url = `${(supabase as any).supabaseUrl || (import.meta.env.VITE_SUPABASE_URL as string)}/functions/v1/upload-reservation-comprobante`;
      const anonKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || "";
      const res = await fetch(url, {
        method: "POST",
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        body: fd,
      });
      const j = await res.json();
      if (!res.ok || !j?.ok) throw new Error(j?.error || "No se pudo subir el comprobante");
      toast({ title: "Comprobante enviado", description: "Te avisamos por email cuando lo validemos." });
      if (input) input.value = "";
      setAmounts((prev) => ({ ...prev, [reservationId]: "" }));
      await load();
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Falló la subida", variant: "destructive" });
    } finally {
      setUploadingId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <Card className="max-w-md">
          <CardContent className="p-6 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
            <p className="text-sm text-muted-foreground">{error || "No encontramos tu reserva."}</p>
            <a href="/eventos">
              <Button variant="outline">Ver eventos</Button>
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { participant, reservations } = data;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto p-4 sm:p-6 space-y-6">
        <div className="text-center py-4">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Reybaud Ciclismo</p>
          <h1 className="text-2xl font-heading font-bold mt-1">Hola, {participant.nombre}</h1>
          <p className="text-sm text-muted-foreground mt-1">Tu espacio para gestionar tus reservas.</p>
        </div>

        {paymentStatus === "approved" && (
          <Card className="border-emerald-600/30 bg-emerald-600/5">
            <CardContent className="p-4 flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-emerald-500 flex-shrink-0" />
              <p className="text-sm">¡Pago recibido! Estamos confirmando tu reserva.</p>
            </CardContent>
          </Card>
        )}
        {paymentStatus === "pending" && (
          <Card className="border-amber-600/30 bg-amber-600/5">
            <CardContent className="p-4 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0" />
              <p className="text-sm">Tu pago está pendiente. Te avisamos cuando se acredite.</p>
            </CardContent>
          </Card>
        )}

        {reservations.length === 0 && (
          <Card>
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              Todavía no tenés reservas asociadas a este perfil.
            </CardContent>
          </Card>
        )}

        {reservations.map((r) => (
          <Card key={r.id} className="overflow-hidden">
            {r.event?.image_url && (
              <img src={r.event.image_url} alt={r.event.title} className="w-full h-40 object-cover" />
            )}
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="text-lg">{r.event?.title}</CardTitle>
                {statusBadge(r)}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {r.event?.date && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Calendar className="w-4 h-4" />
                  <span>
                    {fmtDate(r.event.date)}
                    {r.event.end_date ? ` → ${fmtDate(r.event.end_date)}` : ""}
                  </span>
                </div>
              )}
              {r.event?.location && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <MapPin className="w-4 h-4" />
                  <span>{r.event.location}</span>
                </div>
              )}
              <ReservationRoadbook eventId={r.event_id} />
              {isSanLuisEvent(r.event_id) && (
                <TripConsumerRequestControls
                  eventId={r.event_id}
                  accessToken={token}
                  email={participant.email}
                  reference={r.id}
                />
              )}
              <div className="pt-3 border-t space-y-1">
                <div className="text-xs text-muted-foreground uppercase tracking-wider">Paquete</div>
                <div className="font-medium">{r.package_nombre_snapshot}</div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-3 border-t">
                <div>
                  <div className="text-xs text-muted-foreground">Total</div>
                  <div className="font-semibold">{fmtMoney(r.amount_total, r.currency_snapshot)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Pagado</div>
                  <div className="font-semibold text-emerald-500">{fmtMoney(r.amount_paid, r.currency_snapshot)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Saldo</div>
                  <div className="font-semibold text-primary">
                    {fmtMoney(deudaExigibleReserva(r), r.currency_snapshot)}
                  </div>
                </div>
              </div>

              {paymentsClosed(r.event_id) && <TripNativePaymentStatus reservationId={r.id} accessToken={token} />}
              {r.installments.length > 0 && (
                <div className="pt-3 border-t space-y-2">
                  <div className="text-xs text-muted-foreground uppercase tracking-wider">Cuotas</div>
                  {r.installments.map((i) => (
                    <div key={i.id} className="flex items-center justify-between text-sm p-2 rounded bg-muted/30">
                      <div>
                        <div className="font-medium">Cuota {i.numero}</div>
                        {i.fecha_vencimiento && (
                          <div className="text-xs text-muted-foreground">Vence {fmtDate(i.fecha_vencimiento)}</div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="font-semibold">{fmtMoney(i.monto, r.currency_snapshot)}</div>
                        <Badge variant="outline" className="text-[10px]">
                          {i.estado}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {(() => {
                const next = r.installments.find(
                  (i) =>
                    !["pagada", "condonada"].includes(i.estado) && Number(i.monto) - Number(i.monto_pagado || 0) > 0,
                );
                if (!isSanLuisEvent(r.event_id) || sanLuisNative !== true || sanLuisMp !== true || !next) return null;
                if (
                  r.payment_status === "pagado" ||
                  ["cancelada", "rechazada", "expirada"].includes(r.reservation_status)
                )
                  return null;
                return (
                  <div className="pt-3 border-t space-y-2">
                    <Button className="w-full" disabled={!!mpPaying} onClick={() => void payWithMp(r.id, next.numero)}>
                      {mpPaying === r.id
                        ? "Abriendo Mercado Pago…"
                        : `Pagar con Mercado Pago · ${fmtMoney(Number(next.monto) - Number(next.monto_pagado || 0), r.currency_snapshot)}`}
                    </Button>
                    {mpError && (
                      <p role="alert" className="text-sm text-destructive">
                        {mpError}
                      </p>
                    )}
                  </div>
                );
              })()}

              {!paymentsClosed(r.event_id) &&
                r.payment_status !== "pagado" &&
                !isReservaSinDeuda(r.reservation_status) &&
                (r.event_id !== RIMINI_ID || hasRiminiBalance(r)) && (
                  <div className="pt-3 border-t space-y-2">
                    <TransferInstructions eventId={r.event_id}>
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">
                        Datos para transferir
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                        <div>
                          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Titular</p>
                          <p className="text-sm font-medium">{EVENTOS_TRANSFER_INFO.titular}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(EVENTOS_TRANSFER_INFO.cbu, "CBU")}
                          className="w-full flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 hover:bg-muted/40 transition text-left"
                        >
                          <span>
                            <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">
                              CBU / CVU
                            </span>
                            <span className="text-sm font-mono break-all">{EVENTOS_TRANSFER_INFO.cbu}</span>
                          </span>
                          <Copy className="w-4 h-4 text-muted-foreground shrink-0" />
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(EVENTOS_TRANSFER_INFO.alias, "Alias")}
                          className="w-full flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 hover:bg-muted/40 transition text-left"
                        >
                          <span>
                            <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">
                              Alias
                            </span>
                            <span className="text-sm font-mono">{EVENTOS_TRANSFER_INFO.alias}</span>
                          </span>
                          <Copy className="w-4 h-4 text-muted-foreground shrink-0" />
                        </button>
                        <p className="text-[11px] text-muted-foreground">
                          Transferí {fmtMoney(r.balance_due, r.currency_snapshot)} y subí el comprobante acá abajo.
                        </p>
                      </div>
                    </TransferInstructions>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider pt-2">
                      Comprobante de transferencia
                    </div>
                    {r.last_proof_uploaded_at ? (
                      <div className="flex items-start gap-2 p-3 rounded-md bg-primary/5 border border-primary/20">
                        <CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                        <div className="text-xs">
                          <p className="font-medium text-foreground">Comprobante recibido</p>
                          <p className="text-muted-foreground mt-0.5">
                            Enviado el {fmtDate(r.last_proof_uploaded_at)}. Lo estamos revisando; te avisamos por email
                            cuando lo validemos.
                          </p>
                          <p className="text-muted-foreground mt-1">¿Necesitás reenviarlo? Adjuntá uno nuevo abajo.</p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Subí tu comprobante para que verifiquemos el pago (JPG, PNG, WEBP o PDF, máx. 8MB).
                      </p>
                    )}
                    <input
                      ref={(el) => {
                        fileRefs.current[r.id] = el;
                      }}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="block w-full text-sm text-foreground file:mr-3 file:py-2 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-muted file:text-foreground hover:file:bg-muted/80"
                    />
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">
                        Monto transferido ({r.currency_snapshot}) · saldo pendiente{" "}
                        {fmtMoney(r.balance_due, r.currency_snapshot)}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        placeholder={String(r.balance_due)}
                        value={amounts[r.id] ?? ""}
                        onChange={(e) => setAmounts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-md bg-muted/30 border border-border text-sm text-foreground"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Si estás pagando una cuota o un pago parcial, ingresá solo ese monto.
                      </p>
                    </div>
                    <Button
                      className="w-full"
                      onClick={() => onUpload(r.id, r.balance_due)}
                      disabled={uploadingId === r.id}
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      {uploadingId === r.id ? "Subiendo..." : "Enviar comprobante"}
                    </Button>
                  </div>
                )}

              {r.event_id === RIMINI_ID && <RiminiWithdrawal reservation={r} />}
              {isSanLuisEvent(r.event_id) && token && (
                <div className="pt-3 border-t">
                  <TripCampPrep reservationId={r.id} accessToken={token} />
                </div>
              )}
            </CardContent>
          </Card>
        ))}

        <Card>
          <CardContent className="p-4 text-xs text-muted-foreground space-y-1">
            <p>
              ¿Necesitás ayuda con tu reserva? Escribinos a{" "}
              <a className="text-primary" href="mailto:natalia@ciclismoreybaud.com">
                natalia@ciclismoreybaud.com
              </a>
              .
            </p>
            <p>Guardá este enlace: te da acceso a tu reserva sin usuario ni contraseña.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
