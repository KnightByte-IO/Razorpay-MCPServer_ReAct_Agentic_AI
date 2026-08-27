export type RazorpayCheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  theme?: { color: string };
  notes?: Record<string, string>;
  prefill?: { name?: string; email?: string; contact?: string };
  method?: Record<string, boolean>;
  config?: Record<string, unknown>;
};

export type RazorpaySuccess = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: unknown) => void) => void;
    };
  }
}

function loadScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector("script[data-bb-razorpay]");
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Razorpay Checkout failed to load")));
      return;
    }
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.dataset.bbRazorpay = "1";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Razorpay Checkout failed to load"));
    document.head.appendChild(s);
  });
}

export async function openRazorpayCheckout(options: RazorpayCheckoutOptions): Promise<RazorpaySuccess> {
  await loadScript();
  if (!window.Razorpay) throw new Error("Razorpay Checkout is not available");
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      ...options,
      theme: {
        color: "#0d9488",
        ...(options.theme ?? {}),
      },
      handler: (response: RazorpaySuccess) => resolve(response),
      modal: {
        animation: false,
        backdropclose: false,
        escape: true,
        confirm_close: false,
        ondismiss: () => reject(new Error("Checkout closed")),
      },
    });
    // Do not reject on payment.failed: Checkout lets the user retry Netbanking
    // after a card/3DS error. Rejecting here cancelled the basket while the
    // modal was still open, so every retry showed Authentication failed.
    rzp.open();
  });
}
