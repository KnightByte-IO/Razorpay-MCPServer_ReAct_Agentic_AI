export type RazorpayCheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  theme?: { color: string };
  notes?: Record<string, string>;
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
      handler: (response: RazorpaySuccess) => resolve(response),
      modal: {
        ondismiss: () => reject(new Error("Checkout closed")),
      },
    });
    rzp.on("payment.failed", (resp: unknown) => {
      const msg = typeof resp === "object" && resp && "error" in resp
        ? JSON.stringify((resp as { error: unknown }).error)
        : "Razorpay payment failed";
      reject(new Error(msg));
    });
    rzp.open();
  });
}
