import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Landing } from "./pages/Landing";
import { Vault } from "./pages/Vault";
import { Checkout } from "./pages/Checkout";
import { Merchant } from "./pages/Merchant";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app" element={<Vault />} />
        <Route path="/merchant" element={<Merchant />} />
        <Route path="/pay/:paymentId" element={<Checkout />} />
      </Routes>
    </BrowserRouter>
  );
}
