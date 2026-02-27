import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { SUPABASE_STORAGE_BUCKET, isSupabaseReady, supabase } from "./supabase";

type Currency = "CDF" | "USD";

type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  currency: Currency;
  imageUrl: string;
  createdAt: number;
};

type ShopSettings = {
  shopName: string;
  logoUrl: string;
  address: string;
  phone: string;
  whatsappNumber: string;
  whatsappLink: string;
  defaultCurrency: Currency;
  adminPassword: string;
};

type Toast = {
  id: string;
  message: string;
};

type NotificationItem = {
  id: string;
  type: "info" | "success" | "warning" | "error";
  title: string;
  message: string;
  isRead: boolean;
  readAt: number | null;
  createdAt: number;
};

type NotificationFilter = "all" | "unread" | "read";

const initialSettings: ShopSettings = {
  shopName: "Nova Market",
  logoUrl: "",
  address: "Avenue du Commerce 25, Kinshasa - RDC",
  phone: "+243000000000",
  whatsappNumber: "243000000000",
  whatsappLink: "",
  defaultCurrency: "CDF",
  adminPassword: "123",
};

const LOCAL_PRODUCTS_KEY = "nova_products";
const LOCAL_SETTINGS_KEY = "nova_settings";

type ProductRow = {
  id: string;
  name: string | null;
  description: string | null;
  price: number | string | null;
  stock: number | null;
  currency: string | null;
  image_url: string | null;
  created_at: string | null;
};

type SettingsRow = {
  id: number;
  shop_name: string | null;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  whatsapp_link: string | null;
  default_currency: string | null;
  admin_password: string | null;
};

type NotificationRow = {
  id: string;
  type: string | null;
  title: string | null;
  message: string | null;
  is_read: boolean | null;
  read_at: string | null;
  created_at: string | null;
};

const stars = Array.from({ length: 90 }, (_, index) => ({
  id: index,
  top: `${Math.random() * 100}%`,
  left: `${Math.random() * 100}%`,
  size: `${Math.random() * 3 + 1}px`,
  delay: `${Math.random() * 4}s`,
  duration: `${Math.random() * 4 + 3}s`,
}));

function formatPrice(value: number, currency: Currency) {
  return new Intl.NumberFormat(currency === "CDF" ? "fr-CD" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "CDF" ? 0 : 2,
  }).format(value);
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Impossible de lire le fichier."));
    reader.readAsDataURL(file);
  });
}

export function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<ShopSettings>(initialSettings);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationFilter, setNotificationFilter] = useState<NotificationFilter>("all");
  const [autoHideRead, setAutoHideRead] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [logoClicks, setLogoClicks] = useState(0);
  const [showLogin, setShowLogin] = useState(false);
  const [adminMode, setAdminMode] = useState(false);
  const [adminPasswordInput, setAdminPasswordInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: "",
    description: "",
    price: "",
    stock: "1",
    currency: "CDF" as Currency,
  });
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [newImageFile, setNewImageFile] = useState<File | null>(null);
  const [newLogoFile, setNewLogoFile] = useState<File | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const cartItems = useMemo(
    () =>
      products
        .filter((product) => cart[product.id])
        .map((product) => ({ ...product, quantity: cart[product.id] })),
    [cart, products]
  );

  const mapProductRow = (row: ProductRow): Product => ({
    id: row.id,
    name: row.name || "Article",
    description: row.description || "",
    price: Number(row.price || 0),
    stock: Math.max(0, Number(row.stock ?? 0)),
    currency: row.currency === "USD" ? "USD" : "CDF",
    imageUrl: row.image_url || "",
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  });

  const mapSettingsRow = (row: SettingsRow): ShopSettings => ({
    shopName: row.shop_name || initialSettings.shopName,
    logoUrl: row.logo_url || "",
    address: row.address || initialSettings.address,
    phone: row.phone || initialSettings.phone,
    whatsappNumber: row.whatsapp_number || initialSettings.whatsappNumber,
    whatsappLink: row.whatsapp_link || "",
    defaultCurrency: row.default_currency === "USD" ? "USD" : "CDF",
    adminPassword: row.admin_password || initialSettings.adminPassword,
  });

  const mapNotificationRow = (row: NotificationRow): NotificationItem => ({
    id: row.id,
    type:
      row.type === "success" || row.type === "warning" || row.type === "error" ? row.type : "info",
    title: row.title || "Notification",
    message: row.message || "Mise a jour",
    isRead: Boolean(row.is_read),
    readAt: row.read_at ? new Date(row.read_at).getTime() : null,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  });

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.isRead).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (notificationFilter === "unread") {
      return notifications.filter((notification) => !notification.isRead);
    }
    if (notificationFilter === "read") {
      return notifications.filter((notification) => notification.isRead);
    }
    return notifications;
  }, [notificationFilter, notifications]);

  const displayedNotifications = useMemo(() => {
    if (autoHideRead && notificationFilter === "all") {
      return filteredNotifications.filter((notification) => !notification.isRead);
    }
    return filteredNotifications;
  }, [autoHideRead, filteredNotifications, notificationFilter]);

  const addToast = (message: string) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { id, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 2500);
  };

  const fetchProducts = useCallback(async () => {
    const { data, error } = await supabase
      .from("products")
      .select("id,name,description,price,stock,currency,image_url,created_at")
      .order("created_at", { ascending: false });
    if (error || !data) {
      return;
    }
    setProducts((data as ProductRow[]).map(mapProductRow));
  }, []);

  const fetchSettings = useCallback(async () => {
    const { data, error } = await supabase
      .from("store_settings")
      .select(
        "id,shop_name,logo_url,address,phone,whatsapp_number,whatsapp_link,default_currency,admin_password"
      )
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      return;
    }
    if (!data) {
      await supabase.from("store_settings").upsert({
        id: 1,
        shop_name: initialSettings.shopName,
        logo_url: initialSettings.logoUrl,
        address: initialSettings.address,
        phone: initialSettings.phone,
        whatsapp_number: initialSettings.whatsappNumber,
        whatsapp_link: initialSettings.whatsappLink,
        default_currency: initialSettings.defaultCurrency,
        admin_password: initialSettings.adminPassword,
      });
      setSettings(initialSettings);
      return;
    }
    setSettings(mapSettingsRow(data as SettingsRow));
  }, []);

  const fetchNotifications = useCallback(async () => {
    const { data, error } = await supabase
      .from("notifications")
      .select("id,type,title,message,is_read,read_at,created_at")
      .order("created_at", { ascending: false })
      .limit(20);

    if (error || !data) {
      return;
    }

    setNotifications((data as NotificationRow[]).map(mapNotificationRow));
  }, []);

  useEffect(() => {
    if (!isSupabaseReady) {
      const localProducts = localStorage.getItem(LOCAL_PRODUCTS_KEY);
      const localSettings = localStorage.getItem(LOCAL_SETTINGS_KEY);
      if (localProducts) {
        setProducts(JSON.parse(localProducts));
      }
      if (localSettings) {
        setSettings({ ...initialSettings, ...JSON.parse(localSettings) });
      }
      return;
    }

    void fetchProducts();
    void fetchSettings();
    void fetchNotifications();

    const productsChannel = supabase
      .channel("products-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "products" },
        () => {
          void fetchProducts();
        }
      )
      .subscribe();

    const settingsChannel = supabase
      .channel("settings-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "store_settings", filter: "id=eq.1" },
        () => {
          void fetchSettings();
        }
      )
      .subscribe();

    const notificationsChannel = supabase
      .channel("notifications-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        (payload) => {
          void fetchNotifications();
          if (payload.eventType === "INSERT" && payload.new) {
            const row = payload.new as NotificationRow;
            const title = row.title || "Notification";
            const message = row.message || "Nouvelle activite";
            addToast(`${title}: ${message}`);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(productsChannel);
      supabase.removeChannel(settingsChannel);
      supabase.removeChannel(notificationsChannel);
    };
  }, [fetchNotifications, fetchProducts, fetchSettings]);

  useEffect(() => {
    if (isSupabaseReady) {
      return;
    }
    localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    if (isSupabaseReady) {
      return;
    }
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (!selectedProduct) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedProduct(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedProduct]);

  const addToCart = (productId: string) => {
    const product = products.find((item) => item.id === productId);
    if (!product) {
      return;
    }
    if (product.stock <= 0) {
      addToast("Stock epuise pour cet article.");
      return;
    }
    if ((cart[productId] || 0) >= product.stock) {
      addToast("Quantite maximale en stock atteinte.");
      return;
    }
    setCart((prev) => ({ ...prev, [productId]: (prev[productId] || 0) + 1 }));
    addToast("Article ajoute au panier.");
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => {
      const qty = (prev[productId] || 0) - 1;
      if (qty <= 0) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: qty };
    });
  };

  const uploadFile = async (file: File, folder: "products" | "logo") => {
    if (isSupabaseReady) {
      const safeName = file.name.replace(/\s+/g, "_");
      const filePath = `${folder}/${Date.now()}_${safeName}`;
      const { error } = await supabase.storage
        .from(SUPABASE_STORAGE_BUCKET)
        .upload(filePath, file, { upsert: true });

      if (!error) {
        const { data } = supabase.storage.from(SUPABASE_STORAGE_BUCKET).getPublicUrl(filePath);
        if (data.publicUrl) {
          return data.publicUrl;
        }
      }
    }
    return fileToDataUrl(file);
  };

  const handleAddProduct = async (event: FormEvent) => {
    event.preventDefault();
    if (!newProduct.name || !newProduct.price) {
      addToast("Nom et prix sont obligatoires.");
      return;
    }
    const parsedStock = Number(newProduct.stock);
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      addToast("Le stock doit etre un nombre positif ou zero.");
      return;
    }
    setAddingProduct(true);
    try {
      const imageUrl = newImageFile ? await uploadFile(newImageFile, "products") : "";
      const payload = {
        name: newProduct.name,
        description: newProduct.description,
        price: Number(newProduct.price),
        stock: Math.floor(parsedStock),
        currency: newProduct.currency,
        imageUrl,
      };

      if (isSupabaseReady) {
        const { error } = await supabase.from("products").insert({
          name: payload.name,
          description: payload.description,
          price: payload.price,
          stock: payload.stock,
          currency: payload.currency,
          image_url: payload.imageUrl,
          created_at: new Date().toISOString(),
        });
        if (error) {
          throw new Error(error.message);
        }
      } else {
        setProducts((prev) => [
          { id: crypto.randomUUID(), ...payload, createdAt: Date.now() },
          ...prev,
        ]);
      }

      setNewProduct({
        name: "",
        description: "",
        price: "",
        stock: "1",
        currency: settings.defaultCurrency,
      });
      setNewImageFile(null);
      addToast("Nouveau produit ajoute.");
    } catch {
      addToast("Erreur lors de l'ajout du produit.");
    } finally {
      setAddingProduct(false);
    }
  };

  const handleUpdateStock = async (id: string) => {
    const nextStockRaw = stockDrafts[id];
    const parsed = Number(nextStockRaw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      addToast("Entrez un stock valide.");
      return;
    }

    const safeStock = Math.floor(parsed);
    try {
      if (isSupabaseReady) {
        const { error } = await supabase.from("products").update({ stock: safeStock }).eq("id", id);
        if (error) {
          throw new Error(error.message);
        }
      } else {
        setProducts((prev) =>
          prev.map((item) => (item.id === id ? { ...item, stock: safeStock } : item))
        );
      }
      addToast("Stock mis a jour.");
    } catch {
      addToast("Impossible de mettre a jour le stock.");
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      if (isSupabaseReady) {
        const { error } = await supabase.from("products").delete().eq("id", id);
        if (error) {
          throw new Error(error.message);
        }
      } else {
        setProducts((prev) => prev.filter((item) => item.id !== id));
      }
      addToast("Produit supprime.");
    } catch {
      addToast("Suppression impossible.");
    }
  };

  const handleSaveSettings = async (event: FormEvent) => {
    event.preventDefault();
    setSavingSettings(true);
    try {
      let logoUrl = settings.logoUrl;
      if (newLogoFile) {
        logoUrl = await uploadFile(newLogoFile, "logo");
      }
      const payload = { ...settings, logoUrl };
      if (isSupabaseReady) {
        const { error } = await supabase.from("store_settings").upsert({
          id: 1,
          shop_name: payload.shopName,
          logo_url: payload.logoUrl,
          address: payload.address,
          phone: payload.phone,
          whatsapp_number: payload.whatsappNumber,
          whatsapp_link: payload.whatsappLink,
          default_currency: payload.defaultCurrency,
          admin_password: payload.adminPassword,
        });
        if (error) {
          throw new Error(error.message);
        }
      } else {
        setSettings(payload);
      }
      setSettings(payload);
      setNewLogoFile(null);
      addToast("Parametres de la boutique enregistres.");
    } catch {
      addToast("Erreur d'enregistrement.");
    } finally {
      setSavingSettings(false);
    }
  };

  const openWhatsApp = () => {
    if (!cartItems.length) {
      addToast("Votre panier est vide.");
      return;
    }
    const total = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const lines = cartItems.map(
      (item) => `- ${item.name} x${item.quantity} (${formatPrice(item.price, item.currency)})`
    );
    const message = encodeURIComponent(
      `Bonjour ${settings.shopName}, je veux commander:\n${lines.join("\n")}\nTotal: ${formatPrice(total, settings.defaultCurrency)}`
    );

    const cleanNumber = settings.whatsappNumber.replace(/[^\d]/g, "");
    const baseLink = settings.whatsappLink || `https://wa.me/${cleanNumber}`;
    const separator = baseLink.includes("?") ? "&" : "?";

    if (isSupabaseReady) {
      void supabase.from("notifications").insert({
        type: "success",
        title: "Demande client",
        message: `Une commande WhatsApp est en cours (${cartItems.length} article(s)).`,
      });
    }

    window.open(`${baseLink}${separator}text=${message}`, "_blank", "noopener,noreferrer");
  };

  const markNotificationAsRead = async (id: string) => {
    const target = notifications.find((notification) => notification.id === id);
    if (!target || target.isRead) {
      return;
    }
    const readAt = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((notification) =>
        notification.id === id
          ? { ...notification, isRead: true, readAt: Date.parse(readAt) }
          : notification
      )
    );

    if (isSupabaseReady) {
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true, read_at: readAt })
        .eq("id", id);
      if (error) {
        setNotifications((prev) =>
          prev.map((notification) =>
            notification.id === id ? { ...notification, isRead: false, readAt: null } : notification
          )
        );
      }
    }
  };

  const markAllNotificationsAsRead = async () => {
    const unreadIds = notifications.filter((notification) => !notification.isRead).map((item) => item.id);
    if (!unreadIds.length) {
      return;
    }

    const readAt = new Date().toISOString();
    const localReadAt = Date.parse(readAt);
    setNotifications((prev) => prev.map((notification) => ({ ...notification, isRead: true, readAt: localReadAt })));

    if (isSupabaseReady) {
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true, read_at: readAt })
        .in("id", unreadIds);
      if (error) {
        void fetchNotifications();
      }
    }
  };

  const notificationTone = (type: NotificationItem["type"]) => {
    if (type === "success") return "border-emerald-300/35 bg-emerald-400/10 text-emerald-100";
    if (type === "warning") return "border-amber-300/35 bg-amber-400/10 text-amber-100";
    if (type === "error") return "border-rose-300/35 bg-rose-400/10 text-rose-100";
    return "border-cyan-300/35 bg-cyan-400/10 text-cyan-100";
  };

  const handleLogoClick = () => {
    const next = logoClicks + 1;
    setLogoClicks(next);
    if (next >= 5) {
      setShowLogin(true);
      setLogoClicks(0);
    }
  };

  const handleAdminLogin = (event: FormEvent) => {
    event.preventDefault();
    if (adminPasswordInput === settings.adminPassword) {
      setAdminMode(true);
      setShowLogin(false);
      setAdminPasswordInput("");
      addToast("Mode administrateur active.");
      return;
    }
    addToast("Mot de passe incorrect.");
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#02030a] text-slate-100">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,#1b315f_0%,#05060d_45%,#02030a_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(56,189,248,0.22),transparent_40%),radial-gradient(circle_at_15%_70%,rgba(16,185,129,0.12),transparent_35%)]" />
      <div className="absolute inset-0 opacity-90">
        {stars.map((star) => (
          <span
            key={star.id}
            className="star"
            style={{
              top: star.top,
              left: star.left,
              width: star.size,
              height: star.size,
              animationDelay: star.delay,
              animationDuration: star.duration,
            }}
          />
        ))}
      </div>

      {!isSupabaseReady && (
        <div className="relative z-20 mx-auto max-w-6xl px-4 pt-4">
          <p className="rounded-xl border border-amber-300/40 bg-amber-200/10 px-4 py-2 text-sm text-amber-100">
            Supabase non configure. L'application fonctionne en mode local temporaire.
          </p>
        </div>
      )}

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-12 pt-6 md:px-8">
        <header className="glass-panel animate-reveal flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 md:p-6">
          <button
            type="button"
            onClick={handleLogoClick}
            className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left"
          >
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt="Logo" className="h-12 w-12 rounded-lg object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-cyan-300/20 text-xl">✦</div>
            )}
            <div>
              <p className="font-display text-xl leading-none">{settings.shopName}</p>
              <p className="text-xs text-slate-400">Excellence e-commerce</p>
            </div>
          </button>
          <div className="text-right">
            <p className="text-sm text-slate-300">Contact</p>
            <p className="font-semibold">{settings.phone}</p>
            <p className="mt-1 inline-flex items-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-300/10 px-2 py-1 text-xs text-cyan-100">
              <span className="h-2 w-2 rounded-full bg-cyan-200" />
              Notifications non lues: {unreadCount}
            </p>
          </div>
        </header>

        <section className="glass-panel animate-reveal rounded-3xl p-6 [animation-delay:120ms] md:p-10">
          <h1 className="font-display text-4xl leading-tight md:text-6xl">
            La vitrine digitale qui transforme vos visites en ventes reelles
          </h1>
          <p className="mt-4 max-w-2xl text-slate-300">
            Une experience d'achat premium: produits bien presentes, panier intelligent et validation instantanee par WhatsApp en un clic.
          </p>
          <div className="mt-6 flex flex-wrap gap-3 text-xs text-slate-200">
            <span className="rounded-full border border-cyan-300/40 bg-cyan-400/10 px-3 py-1">Paiement flexible</span>
            <span className="rounded-full border border-emerald-300/40 bg-emerald-400/10 px-3 py-1">Support WhatsApp rapide</span>
            <span className="rounded-full border border-white/25 bg-white/5 px-3 py-1">Catalogue dynamique</span>
          </div>
        </section>

        <section className="animate-reveal grid gap-6 [animation-delay:220ms] md:grid-cols-[1fr_320px]">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product, index) => (
              <article
                key={product.id}
                className="glass-panel product-card rounded-2xl p-3"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedProduct(product)}
                  className="product-image-zoom mb-3 block aspect-square w-full overflow-hidden rounded-xl bg-slate-900/70"
                >
                  {product.imageUrl ? (
                    <img src={product.imageUrl} alt={product.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-4xl text-slate-500">🛍️</div>
                  )}
                </button>
                <h3 className="font-display text-xl">{product.name}</h3>
                <p className="mt-1 text-sm text-slate-300">{product.description}</p>
                <div className="mt-3 flex items-center justify-between">
                  <strong>{formatPrice(product.price, product.currency)}</strong>
                  {product.stock > 0 ? (
                    <span className="rounded-full border border-emerald-300/40 bg-emerald-400/10 px-2 py-1 text-xs text-emerald-200">
                      Stock: {product.stock}
                    </span>
                  ) : (
                    <span className="stock-alert rounded-full border border-rose-300/60 bg-rose-500/20 px-2 py-1 text-xs font-semibold text-rose-100">
                      Stock epuise
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(product)}
                    className="rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-slate-100 transition hover:bg-white/10"
                  >
                    Voir details
                  </button>
                  <button
                    type="button"
                    onClick={() => addToCart(product.id)}
                    disabled={product.stock <= 0}
                    className="rounded-lg bg-cyan-300 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 hover:bg-cyan-200 disabled:cursor-not-allowed disabled:bg-slate-500"
                  >
                    {product.stock > 0 ? "Ajouter" : "Rupture"}
                  </button>
                </div>
              </article>
            ))}
            {!products.length && (
              <div className="glass-panel col-span-full rounded-2xl p-6 text-center text-slate-300">
                Aucun article pour le moment.
              </div>
            )}
          </div>

          <aside className="glass-panel h-fit rounded-2xl p-4">
            <h2 className="font-display text-2xl">Panier</h2>
            <div className="mt-4 space-y-3">
              {cartItems.map((item) => (
                <div key={item.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <p className="font-medium">{item.name}</p>
                  <p className="text-sm text-slate-300">
                    {formatPrice(item.price, item.currency)} x {item.quantity}
                  </p>
                  <button
                    type="button"
                    className="mt-2 text-xs text-rose-300"
                    onClick={() => removeFromCart(item.id)}
                  >
                    Retirer un
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={openWhatsApp}
              className="mt-4 w-full rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-emerald-950 transition hover:-translate-y-0.5 hover:bg-emerald-300"
            >
              Commander sur WhatsApp
            </button>
          </aside>
        </section>

        <footer className="glass-panel animate-reveal rounded-2xl p-5 [animation-delay:300ms]">
          <p className="text-sm text-slate-300">Adresse</p>
          <p className="mt-1 font-medium">{settings.address}</p>
          <p className="mt-2 text-sm text-slate-300">Telephone: {settings.phone}</p>
        </footer>

        <section className="glass-panel animate-reveal rounded-2xl p-5 [animation-delay:360ms]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-2xl">Notifications instantanees</h2>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Sync en temps reel</span>
              <label className="flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-2 py-1 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={autoHideRead}
                  onChange={(event) => setAutoHideRead(event.target.checked)}
                  className="h-3.5 w-3.5 accent-cyan-300"
                />
                Masquer lues auto
              </label>
              <button
                type="button"
                onClick={markAllNotificationsAsRead}
                className="rounded-lg border border-white/20 px-2 py-1 text-xs text-slate-200 hover:bg-white/10"
              >
                Tout marquer lu
              </button>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setNotificationFilter("all")}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                notificationFilter === "all"
                  ? "border-cyan-200/70 bg-cyan-300/15 text-cyan-100"
                  : "border-white/25 text-slate-200 hover:bg-white/10"
              }`}
            >
              Toutes ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setNotificationFilter("unread")}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                notificationFilter === "unread"
                  ? "border-cyan-200/70 bg-cyan-300/15 text-cyan-100"
                  : "border-white/25 text-slate-200 hover:bg-white/10"
              }`}
            >
              Non lues ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => setNotificationFilter("read")}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                notificationFilter === "read"
                  ? "border-cyan-200/70 bg-cyan-300/15 text-cyan-100"
                  : "border-white/25 text-slate-200 hover:bg-white/10"
              }`}
            >
              Lues ({notifications.length - unreadCount})
            </button>
          </div>
          <div className="space-y-2">
            {displayedNotifications.map((notif) => (
              <article
                key={notif.id}
                className={`rounded-xl border px-3 py-2 ${notificationTone(notif.type)}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{notif.title}</p>
                    <p className="text-sm opacity-90">{notif.message}</p>
                    <p className="mt-1 text-xs opacity-75">
                      {notif.isRead ? "Statut: Lu" : "Statut: Non lu"}
                    </p>
                  </div>
                  {!notif.isRead && (
                    <button
                      type="button"
                      onClick={() => void markNotificationAsRead(notif.id)}
                      className="rounded-md border border-white/20 px-2 py-1 text-xs hover:bg-white/10"
                    >
                      Marquer lu
                    </button>
                  )}
                </div>
              </article>
            ))}
            {!displayedNotifications.length && (
              <p className="text-sm text-slate-400">
                {notifications.length
                  ? autoHideRead && notificationFilter === "all"
                    ? "Aucune notification non lue a afficher."
                    : "Aucune notification pour ce filtre."
                  : "Aucune notification pour le moment."}
              </p>
            )}
          </div>
        </section>
      </main>

      <div className="relative z-10 border-y border-cyan-200/20 bg-slate-950/80 py-2 backdrop-blur">
        <div className="marquee-track">
          <span className="marquee-item">cree par Christian MBWETE / 0895180889</span>
          <span className="marquee-item">cree par Christian MBWETE / 0895180889</span>
        </div>
      </div>

      {showLogin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleAdminLogin} className="glass-panel w-full max-w-sm rounded-2xl p-6">
            <h3 className="font-display text-2xl">Acces administrateur</h3>
            <input
              type="password"
              value={adminPasswordInput}
              onChange={(event) => setAdminPasswordInput(event.target.value)}
              placeholder="Mot de passe (defaut 123)"
              className="mt-4 w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2 outline-none"
            />
            <div className="mt-4 flex gap-2">
              <button type="submit" className="flex-1 rounded-lg bg-cyan-300 py-2 font-semibold text-slate-950">
                Entrer
              </button>
              <button
                type="button"
                className="flex-1 rounded-lg border border-white/30 py-2"
                onClick={() => setShowLogin(false)}
              >
                Fermer
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedProduct && (
        <div
          className="fixed inset-0 z-[55] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setSelectedProduct(null)}
        >
          <article
            className="glass-panel modal-card max-h-[90vh] w-full max-w-3xl overflow-auto rounded-3xl p-4 md:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="grid gap-4 md:grid-cols-[1.05fr_1fr]">
              <div className="overflow-hidden rounded-2xl bg-slate-900/80">
                {selectedProduct.imageUrl ? (
                  <img
                    src={selectedProduct.imageUrl}
                    alt={selectedProduct.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex min-h-64 items-center justify-center text-6xl text-slate-500">🛍️</div>
                )}
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.22em] text-cyan-200/90">Detail article</p>
                <h3 className="mt-2 font-display text-3xl">{selectedProduct.name}</h3>
                <p className="mt-3 text-slate-300">{selectedProduct.description || "Aucune description."}</p>
                <p className="mt-5 text-2xl font-semibold">
                  {formatPrice(selectedProduct.price, selectedProduct.currency)}
                </p>
                <p className="mt-2 text-sm text-slate-300">
                  Stock: {selectedProduct.stock > 0 ? selectedProduct.stock : "Epuise"}
                </p>
                <div className="mt-6 flex gap-2">
                  <button
                    type="button"
                    onClick={() => addToCart(selectedProduct.id)}
                    disabled={selectedProduct.stock <= 0}
                    className="rounded-xl bg-cyan-300 px-4 py-2 font-semibold text-slate-950 transition hover:-translate-y-0.5 hover:bg-cyan-200 disabled:cursor-not-allowed disabled:bg-slate-500"
                  >
                    {selectedProduct.stock > 0 ? "Ajouter au panier" : "Rupture"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(null)}
                    className="rounded-xl border border-white/25 px-4 py-2 text-slate-100 transition hover:bg-white/10"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            </div>
          </article>
        </div>
      )}

      {adminMode && (
        <div className="fixed right-3 top-3 z-40 max-h-[95vh] w-[min(96vw,430px)] overflow-auto rounded-2xl border border-cyan-200/30 bg-slate-950/95 p-4 shadow-2xl shadow-cyan-950/50 backdrop-blur">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-xl">Admin</h3>
            <button type="button" className="text-sm text-cyan-200" onClick={() => setAdminMode(false)}>
              Deconnexion
            </button>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="font-semibold">Parametres boutique</p>
            <input
              value={settings.shopName}
              onChange={(event) => setSettings((prev) => ({ ...prev, shopName: event.target.value }))}
              placeholder="Nom boutique"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <input
              value={settings.phone}
              onChange={(event) => setSettings((prev) => ({ ...prev, phone: event.target.value }))}
              placeholder="Telephone"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <input
              value={settings.address}
              onChange={(event) => setSettings((prev) => ({ ...prev, address: event.target.value }))}
              placeholder="Adresse"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <input
              value={settings.whatsappNumber}
              onChange={(event) => setSettings((prev) => ({ ...prev, whatsappNumber: event.target.value }))}
              placeholder="Numero WhatsApp"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <input
              value={settings.whatsappLink}
              onChange={(event) => setSettings((prev) => ({ ...prev, whatsappLink: event.target.value }))}
              placeholder="Lien WhatsApp (optionnel)"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <input
              value={settings.adminPassword}
              onChange={(event) => setSettings((prev) => ({ ...prev, adminPassword: event.target.value }))}
              placeholder="Mot de passe admin"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <select
              value={settings.defaultCurrency}
              onChange={(event) =>
                setSettings((prev) => ({ ...prev, defaultCurrency: event.target.value as Currency }))
              }
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            >
              <option value="CDF">CDF</option>
              <option value="USD">$ (USD)</option>
            </select>
            <label className="block text-sm text-slate-300">Logo (PC ou telephone)</label>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => setNewLogoFile(event.target.files?.[0] || null)}
              className="w-full text-sm"
            />
            <button
              type="submit"
              disabled={savingSettings}
              className="w-full rounded-lg bg-cyan-300 px-3 py-2 font-semibold text-slate-950 disabled:opacity-60"
            >
              {savingSettings ? "Enregistrement..." : "Sauvegarder"}
            </button>
          </form>

          <form onSubmit={handleAddProduct} className="mt-4 space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="font-semibold">Ajouter article</p>
            <input
              value={newProduct.name}
              onChange={(event) => setNewProduct((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="Nom article"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <textarea
              value={newProduct.description}
              onChange={(event) => setNewProduct((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="Description"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <input
              type="number"
              value={newProduct.price}
              onChange={(event) => setNewProduct((prev) => ({ ...prev, price: event.target.value }))}
              placeholder="Prix"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <input
              type="number"
              min={0}
              value={newProduct.stock}
              onChange={(event) => setNewProduct((prev) => ({ ...prev, stock: event.target.value }))}
              placeholder="Stock"
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            />
            <select
              value={newProduct.currency}
              onChange={(event) =>
                setNewProduct((prev) => ({ ...prev, currency: event.target.value as Currency }))
              }
              className="w-full rounded-lg border border-white/20 bg-black/30 px-3 py-2"
            >
              <option value="CDF">CDF</option>
              <option value="USD">USD ($)</option>
            </select>
            <label className="block text-sm text-slate-300">Image produit (upload direct)</label>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => setNewImageFile(event.target.files?.[0] || null)}
              className="w-full text-sm"
            />
            <button
              type="submit"
              disabled={addingProduct}
              className="w-full rounded-lg bg-emerald-400 px-3 py-2 font-semibold text-emerald-950 disabled:opacity-60"
            >
              {addingProduct ? "Ajout en cours..." : "Ajouter produit"}
            </button>
          </form>

          <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="font-semibold">Stock et suppression</p>
            {products.map((product) => (
              <div key={product.id} className="flex items-center justify-between gap-3 rounded-lg bg-black/30 p-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{product.name}</span>
                <input
                  type="number"
                  min={0}
                  value={stockDrafts[product.id] ?? String(product.stock)}
                  onChange={(event) =>
                    setStockDrafts((prev) => ({ ...prev, [product.id]: event.target.value }))
                  }
                  className="w-20 rounded border border-white/20 bg-black/40 px-2 py-1"
                />
                <button
                  type="button"
                  className="rounded bg-cyan-300 px-2 py-1 text-cyan-950"
                  onClick={() => void handleUpdateStock(product.id)}
                >
                  Stock
                </button>
                <button
                  type="button"
                  className="rounded bg-rose-400 px-2 py-1 text-rose-950"
                  onClick={() => handleDeleteProduct(product.id)}
                >
                  Suppr.
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed right-4 top-4 z-[60] space-y-2">
        {toasts.map((toast) => (
          <div key={toast.id} className="rounded-lg border border-white/20 bg-black/80 px-3 py-2 text-sm">
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
