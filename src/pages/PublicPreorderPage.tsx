import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ArrowLeft, CalendarClock, Package, ShoppingBag } from "lucide-react";
import PreorderReserveDialog from "@/components/store/PreorderReserveDialog";
import { formatPrice } from "@/lib/currency";

const PublicPreorderPage = () => {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [alumnoId, setAlumnoId] = useState<string | null>(null);
  const [reservedUnits, setReservedUnits] = useState<number>(0);
  const [comboItems, setComboItems] = useState<any[]>([]);
  const [openReserve, setOpenReserve] = useState(false);

  useEffect(() => {
    const load = async () => {
      const [pRes, sess] = await Promise.all([
        supabase.from("store_products").select("*").eq("id", productId!).maybeSingle(),
        supabase.auth.getUser(),
      ]);
      setProduct(pRes.data);
      const { data: r } = await supabase.rpc("get_preorder_reserved_units" as any, { p_product_id: productId });
      setReservedUnits(typeof r === "number" ? r : 0);
      if ((pRes.data as any)?.is_combo) {
        const { data: items } = await supabase
          .from("store_combo_items" as any)
          .select("id, component_product_id, internal_name, precio_individual, internal_price, obligatorio, sort_order")
          .eq("combo_id", productId!)
          .order("sort_order");
        const resolved: any[] = [];
        for (const it of (items || []) as any[]) {
          let name = it.internal_name;
          if (it.component_product_id) {
            const { data: cp } = await supabase.from("store_products").select("name").eq("id", it.component_product_id).maybeSingle();
            name = cp?.name || "Componente";
          }
          resolved.push({ ...it, display_name: name });
        }
        setComboItems(resolved);
      }
      const uid = sess.data.user?.id;
      if (uid) {
        setHasSession(true);
        const { data: canonicalId } = await supabase.rpc("current_alumno_id");
        if (canonicalId) {
          const { data: al } = await supabase.from("alumnos").select("id").eq("id", canonicalId).maybeSingle();
          setAlumnoId(al?.id || null);
        }
      }
      setLoading(false);
    };
    if (productId) load();
  }, [productId]);

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground">Cargando...</div>;
  }

  if (!product) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-center p-6">
        <div>
          <h1 className="text-xl font-heading font-bold mb-2">Preventa no disponible</h1>
          <p className="text-muted-foreground">Este producto no está activo o la preventa fue cerrada.</p>
          <Button className="mt-4" onClick={() => navigate("/")}>Ir al inicio</Button>
        </div>
      </div>
    );
  }

  const cupoRestante = product.preorder_total_units
    ? Math.max(0, product.preorder_total_units - reservedUnits)
    : null;

  const handleReserve = () => {
    if (!alumnoId) {
      navigate(`/?${hasSession ? "vincular=1&" : ""}returnTo=${encodeURIComponent(`/preventa/${productId}`)}`);
      return;
    }
    setOpenReserve(true);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 bg-background/90 backdrop-blur-sm border-b border-border">
        <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Volver
          </button>
          <button
            onClick={() => navigate("/")}
            className="text-sm font-heading font-semibold text-primary uppercase tracking-wider"
          >
            Inicio
          </button>
        </div>
      </header>
      <div className="max-w-md mx-auto p-4 space-y-4">
        <div className="aspect-square rounded-xl overflow-hidden bg-secondary border border-border">
          {product.image_url ? (
            <img src={product.image_url} alt={product.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-muted-foreground">Sin imagen</div>
          )}
        </div>

        <div className="space-y-1">
          <span className="inline-block text-[10px] font-heading font-bold uppercase tracking-wider bg-primary text-primary-foreground px-2 py-0.5 rounded">
            Preventa
          </span>
          <h1 className="text-2xl font-heading font-bold">{product.name}</h1>
          <p className="text-3xl font-heading font-bold text-primary">
            {formatPrice(Number(product.price), product.currency || "ARS")}
          </p>
        </div>

        {product.preorder_description && (
          <p className="text-sm text-muted-foreground whitespace-pre-line">{product.preorder_description}</p>
        )}

        {product.is_combo && comboItems.length > 0 && (
          <div className="rounded-xl border border-border bg-card p-4 space-y-2">
            <h3 className="text-sm font-heading font-bold uppercase tracking-wider">Incluye</h3>
            <ul className="divide-y divide-border">
              {comboItems.map((it) => (
                <li key={it.id} className="py-2 flex justify-between items-center text-sm">
                  <span>
                    {it.display_name}
                    {!it.obligatorio && <span className="ml-1 text-[10px] text-muted-foreground">(opcional)</span>}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {formatPrice(Number(it.precio_individual || it.internal_price || 0), product.currency || "ARS")}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-muted-foreground">Podés reservar el combo completo o solo las prendas que quieras.</p>
          </div>
        )}

        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-2 text-sm">
          {product.preorder_deadline && (
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-primary" />
              <span>Reservás hasta: <b>{new Date(product.preorder_deadline).toLocaleDateString("es-AR")}</b></span>
            </div>
          )}
          {product.preorder_estimated_delivery && (
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-primary" />
              <span>Entrega estimada: <b>{new Date(product.preorder_estimated_delivery).toLocaleDateString("es-AR")}</b></span>
            </div>
          )}
          {cupoRestante !== null && (
            <div className="text-xs text-muted-foreground">
              Cupo restante: <b className="text-foreground">{cupoRestante}</b> de {product.preorder_total_units}
            </div>
          )}
        </div>

        <Button onClick={handleReserve} className="w-full h-12 text-base" disabled={cupoRestante === 0}>
          <ShoppingBag className="w-5 h-5 mr-2" />
          {cupoRestante === 0 ? "Sin cupo" : alumnoId ? "Reservar mi unidad" : hasSession ? "Vincular mi ficha para reservar" : "Ingresar para reservar"}
        </Button>

        <p className="text-[11px] text-muted-foreground text-center">
          Tu cupo se confirma cuando validamos el pago de la seña.
        </p>
      </div>

      <PreorderReserveDialog
        open={openReserve}
        onOpenChange={setOpenReserve}
        product={product}
        alumnoId={alumnoId}
      />
    </div>
  );
};

export default PublicPreorderPage;
