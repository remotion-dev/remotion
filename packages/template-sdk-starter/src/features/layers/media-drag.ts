/**
 * Whether a drag may contain media. A browser only tells the types until the
 * drop. Rows of the timeline and compositions are dragged with other types.
 */
export const mayContainMedia = (dataTransfer: DataTransfer | null) =>
  dataTransfer !== null &&
  (dataTransfer.types.includes("Files") ||
    dataTransfer.types.includes("text/uri-list"));

/** The address of the dropped media, or `null` for a local file. */
export const getDroppedMediaUrl = (dataTransfer: DataTransfer) => {
  // An image of another page can contain a file as well as its address.
  const url = dataTransfer.getData("URL");
  return url === "" && dataTransfer.types.includes("Files") ? null : url;
};
