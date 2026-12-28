// Until the drop, a browser only tells the types of what is dragged.
export const mayContainMedia = (dataTransfer: DataTransfer | null) =>
  dataTransfer !== null &&
  (dataTransfer.types.includes("Files") ||
    dataTransfer.types.includes("text/uri-list"));

export const getDroppedMediaUrl = (dataTransfer: DataTransfer) => {
  // An image of another page can contain a file as well as its address.
  const url = dataTransfer.getData("URL");
  return url === "" && dataTransfer.types.includes("Files") ? null : url;
};
