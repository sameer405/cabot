import React, { Suspense } from 'react';
import { Button, Grid } from '@mui/material';

import Spinner from '../widgets/Spinner';
import SomethingWentWrong from '../Errorboundary/SomethingWentWrong';
import App from '../../App';
import useDataAppBySlug from '../../hooks/useDataAppBySlug';

const SecuredApp: React.FC = () => {
	const { data, isLoading, isError, refetch } = useDataAppBySlug();

	if (isError) {
		return (
			<SomethingWentWrong
				heading='Something went wrong'
				subtitle1='Please retry and if issue persists, resolve by deleting the current dataapp, and creating a new one.'
				extra={
					<Button variant='outlined' onClick={() => refetch()}>
						Retry
					</Button>
				}
			/>
		);
	}

	if (isLoading || !data) {
		return (
			<Grid container height='100%' width='100vw' pt='5%' justifyContent='center'>
				<Spinner />
			</Grid>
		);
	}

	return (
		<Suspense fallback={<Spinner />}>
			<App data={data} />
		</Suspense>
	);
};

export default SecuredApp;
