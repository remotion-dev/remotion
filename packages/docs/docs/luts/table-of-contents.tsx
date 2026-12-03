import React from 'react';
import {Grid} from '../../components/TableOfContents/Grid';
import {TOCItem} from '../../components/TableOfContents/TOCItem';
import {getLutPreview, getLutSlug, lutList} from './lut-list';

export const TableOfContents: React.FC = () => {
	return (
		<div>
			<Grid>
				{lutList.map(({name, description}) => (
					<TOCItem key={name} link={`/docs/luts/${getLutSlug(name)}`}>
						<div
							style={{
								display: 'grid',
								gridTemplateColumns: 'auto minmax(0, 1fr)',
								alignItems: 'center',
								gap: 12,
							}}
						>
							<img
								src={getLutPreview(name, 'wildlife')}
								alt=""
								loading="lazy"
								style={{
									width: 64,
									aspectRatio: '16 / 9',
									objectFit: 'cover',
									borderRadius: 4,
								}}
							/>
							<div style={{minWidth: 0}}>
								<strong>{name}</strong>
								<div>{description}</div>
							</div>
						</div>
					</TOCItem>
				))}
			</Grid>
		</div>
	);
};
