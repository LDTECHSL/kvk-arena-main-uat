import axios from "axios";
import { getEnv } from "@/env";

const { API_URL } = getEnv();
const BOOKING_API_URL = `${API_URL}badminton/bookings/`;

const getToken = () => {
  const cashier = localStorage.getItem("cashier")
    ? JSON.parse(localStorage.getItem("cashier") as string)
    : null;

  return cashier ? cashier.token : null;
};

const getAuthHeaders = () => {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const bookingSlots = async (bookingData: any) => {
    try {
        const response = await axios.post(`${BOOKING_API_URL}multi-hold`, bookingData, {
            headers: getAuthHeaders(),
        });
        return response.data;
    } catch (error) {
        throw error;
    }
}

export const confirmBooking = async (customerData: any) => {
    try {
        const response = await axios.post(`${BOOKING_API_URL}confirm-multi`, customerData, {
            headers: getAuthHeaders(),
        });
        return response.data;
    } catch (error) {
        throw error;
    }
}

export const createBadmintonMultiPayment = async (body: {
    holdIds: string[];
    customerName: string;
    phoneNumber: string;
}) => {
    try {
        const response = await axios.post(`${BOOKING_API_URL}create-multi`, body, {
            headers: getAuthHeaders(),
        });
        return response.data;
    } catch (error) {
        throw error;
    }
}
const PUBLIC_SLIP_API_URL = `${API_URL}member-badminton-bookings/public-slips`;

export type PublicSlipBankTransfer = {
    bankName: string;
    accountOwnerName: string;
    accountNumber: string;
    branchName: string;
};

export type PublicSlipBooking = {
    reference: string;
    finalAmount: number;
    paymentDueUtc: string;
    smsSent: boolean;
    slotCount: number;
    bankTransfer: PublicSlipBankTransfer | null;
    status: string;
};

// Holds the selected slots for the bank transfer window and sends the customer an SMS with the tracking link.
export const createPublicSlipBooking = async (body: {
    holdIds: string[];
    customerName: string;
    phoneNumber: string;
    expectedAmount: number;
}): Promise<PublicSlipBooking> => {
    const response = await axios.post(PUBLIC_SLIP_API_URL, body);
    return response.data;
};

export const getPublicSlipBlob = async (reference: string) => {
    const response = await axios.get(`${PUBLIC_SLIP_API_URL}/${reference}/slip`, { responseType: "blob" });
    return response.data as Blob;
};

export const uploadPublicSlip =async (reference: string, file: File) => {
    const form = new FormData();
    form.append("slip", file);
    const response = await axios.post(`${PUBLIC_SLIP_API_URL}/${reference}/slip`, form);
    return response.data as { reference: string; status: string };
};
