import { getDroppedMediaUrl } from "@remotion/sdk";

// Until the drop, a browser only tells the types of what is dragged.
export const mayContainMedia = (dataTransfer: DataTransfer | null) =>
  dataTransfer !== null &&
  (dataTransfer.types.includes("Files") ||
    dataTransfer.types.includes("text/uri-list"));

export const getDroppedAddress = (dataTransfer: DataTransfer) => {
  // Without media, the address is still needed to say why it is refused.
  const url =
    getDroppedMediaUrl({ dataTransfer }) ?? dataTransfer.getData("URL");
  return url === "" && dataTransfer.types.includes("Files") ? null : url;
};
