import apiClient from "@/lib/api";

export interface UploadedMedia {
    url: string;
    type: "image" | "video" | "audio" | "document";
    publicId?: string;
    resourceType?: string;
    altText?: string;
}

/**
 * Upload a single media file through the API gateway and normalize metadata.
 */
export async function uploadMediaFile(file: File): Promise<UploadedMedia> {
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiClient.post("/media/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
    });
    const data = res.data?.data || res.data || {};
    if (!data?.url) {
        throw new Error("Media upload did not return a URL.");
    }
    const mime = file.type || "";
    const type: UploadedMedia["type"] = mime.startsWith("video/")
        ? "video"
        : mime.startsWith("audio/")
          ? "audio"
          : mime.startsWith("image/")
            ? "image"
            : "document";
    return {
        url: data.url,
        type,
        publicId: data.publicId,
        resourceType: data.resourceType,
        altText: data.altText || "",
    };
}

/**
 * Upload multiple post attachments concurrently.
 */
export async function uploadPostMedia(files: File[]): Promise<UploadedMedia[]> {
    return Promise.all(files.map(uploadMediaFile));
}
