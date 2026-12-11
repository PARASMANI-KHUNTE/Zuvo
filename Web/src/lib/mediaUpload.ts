import apiClient from "@/lib/api";

export interface UploadedMedia {
    url: string;
    type: "image" | "video" | "audio" | "document";
    altText?: string;
}

export async function uploadPostMedia(files: File[]): Promise<UploadedMedia[]> {
    const uploaded: UploadedMedia[] = [];
    for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        const res = await apiClient.post("/media/upload", formData, {
            headers: { "Content-Type": "multipart/form-data" },
        });
        const data = res.data?.data || res.data;
        if (data?.url) {
            const mime = file.type || "";
            const type: UploadedMedia["type"] = mime.startsWith("video/")
                ? "video"
                : mime.startsWith("audio/")
                  ? "audio"
                  : mime.startsWith("image/")
                    ? "image"
                    : "document";
            uploaded.push({ url: data.url, type, altText: data.altText || "" });
        }
    }
    return uploaded;
}
