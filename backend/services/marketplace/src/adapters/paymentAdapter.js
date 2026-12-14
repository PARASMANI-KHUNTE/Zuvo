/**
 * Payment & Escrow Adapter Hook (ADR-09 / Phase 5.2 boundary)
 * v1 operates peer-to-peer local meetup / cash / direct invoice; Stripe Connect or Razorpay Connect
 * adapters plug cleanly behind createEscrowIntent() without mutating marketplace controllers.
 */
async function createEscrowIntent({ listingId, buyerId, sellerId, amount, currency = "USD" }, env = process.env) {
    const provider = env.ESCROW_PROVIDER || "none_v1_cash_meet";
    if (provider === "stripe_connect" && env.STRIPE_SECRET_KEY) {
        return {
            provider,
            status: "requires_payment_method",
            listingId,
            buyerId,
            sellerId,
            amount,
            currency,
        };
    }
    return {
        provider: "none_v1_cash_meet",
        status: "offline_agreed",
        listingId,
        buyerId,
        sellerId,
        amount,
        currency,
    };
}

module.exports = {
    createEscrowIntent,
};
