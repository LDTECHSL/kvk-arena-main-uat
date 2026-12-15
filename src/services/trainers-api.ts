import { getEnv } from "../env";
import axios from "axios";

const API_BASE_URL = "/arena-session/gym/trainers";

export const createRequest = async (data: FormData) =>
    (await axios.post(API_BASE_URL, data)).data;

export const updateRequest = async (id: string, data: FormData) =>
    (await axios.put(`${API_BASE_URL}/${encodeURIComponent(id)}`, data)).data;

export const getRequestById = async (id: string) =>
    (await axios.get(`${API_BASE_URL}/${encodeURIComponent(id)}`)).data;

export const getTrainers = async () => {
    try {
        const response = await axios.get(getEnv().API_URL + "gym/members/trainers");
        return response.data;
    } catch (error) {
        throw error;
    }
}