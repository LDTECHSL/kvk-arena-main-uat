import {getEnv} from "../env";
import axios from "axios";

const API_BASE_URL = getEnv().API_URL + "gym/members";

export const registerMember = async (memberData: any) => {
    try {
        const response = await axios.post(API_BASE_URL, memberData);
        return response.data;
    } catch (error) {
        throw error;
    }
}

const session = "/arena-session";

export const loginMember = async (credentials: { username: string; password: string }, checkout = false) => {
    const response = await axios.post(`${session}/${checkout ? "checkout-login" : "login"}`, credentials);
    const account = response.data;
    if (!account?.memberId || !Number.isFinite(account.sessionExpiresAt)) {
        throw new Error("Gym sign-in returned an invalid session.");
    }
    return account;
};

export const logoutMember = async () => {
    const response = await axios.post(`${session}/logout`);
    if (response.status !== 204) throw new Error("Gym sign-out was not confirmed.");
};

export const getMember = async (memberId: string) =>
    (await axios.get(`${session}/gym/members/${encodeURIComponent(memberId)}`)).data;

export const updateMember = async (memberId: string, memberData: unknown) =>
    (await axios.put(`${session}/gym/members/${encodeURIComponent(memberId)}`, memberData)).data;

export const changePassword = async (memberId: string, passwordData: unknown) =>
    (await axios.put(`${session}/gym/members/change-password`, passwordData, { params: { memberId } })).data;
