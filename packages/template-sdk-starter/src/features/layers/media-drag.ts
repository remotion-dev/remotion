import { getDroppedMediaUrl } from "@remotion/sdk";

// Until the drop, a browser only tells the types of what is dragged.
export const mayContainMedia = (dataTransfer: DataTransfer | null) =>
  dataTransfer !== null &&
  (dataTransfer.types.includes("Files") ||
    dataTransfer.types.includes("text/uri-list"));

export const getDroppedAddress = (dataTransfer: DataTransfer) => {
  const address = dataTransfer.getData("URL");
  // The editor refuses these addresses with a text.
  if (/^(blob|data):/i.test(address)) {
    return address;
  }

  const url = getDroppedMediaUrl({ dataTransfer }) ?? address;
  return url === "" && dataTransfer.types.includes("Files") ? null : url;
};
