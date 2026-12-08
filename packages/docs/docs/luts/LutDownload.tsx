import React, {useState} from 'react';
import {getLutSlug, type LutName} from './lut-list';

export const LutDownload: React.FC<{readonly name: LutName}> = ({name}) => {
	const filename = `${getLutSlug(name)}.cube`;
	const url = `https://remotion.media/luts/${filename}`;
	const [failed, setFailed] = useState(false);

	return (
		<p>
			<a
				href={url}
				onClick={async (event) => {
					if (
						event.metaKey ||
						event.ctrlKey ||
						event.shiftKey ||
						event.altKey
					) {
						return;
					}

					event.preventDefault();
					setFailed(false);
					try {
						const response = await fetch(url);
						if (!response.ok) {
							throw new Error(response.statusText);
						}

						const objectUrl = URL.createObjectURL(await response.blob());
						const link = document.createElement('a');
						link.href = objectUrl;
						link.download = filename;
						link.click();
						setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
					} catch {
						setFailed(true);
					}
				}}
			>
				Download {filename}
			</a>
			{failed && <span role="alert"> Download failed. Please try again.</span>}
		</p>
	);
};
