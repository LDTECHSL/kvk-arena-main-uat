import axios from "axios";

const API_BASE_URL = "/arena-session/payments";

function paymentAuth(memberId: string) {
    return { headers: { "X-Arena-Member": memberId } };
}

export const createPayment = async (body: { memberId: string; membershipPlanId: string; amount: number }) => {
    try{
        const response = await axios.post(API_BASE_URL + "/create", body, paymentAuth(body.memberId));
        return response.data;
    } catch (error) {
        throw error;
    }
}

export const reversePayment = async (body: { memberId: string; membershipPlanId: string; orderId: string }) => {
    try{
        const response = await axios.post(API_BASE_URL + "/reverse", body, paymentAuth(body.memberId));
        return response.data;
    } catch (error) {
        throw error;
    }
}

export const getPaymentStatus = async (orderId: string, memberId: string) => {
    const response = await axios.get(`${API_BASE_URL}/status/${encodeURIComponent(orderId)}`, {
        params: { memberId },
        ...paymentAuth(memberId),
        timeout: 10000,
    });
    return response.data;
};
