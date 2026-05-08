import React from 'react';
import { Grid, Typography } from '@mui/material';
import { makeStyles } from '@mui/styles';

const useStyles = makeStyles({
	container: {
		display: 'flex',
		margin: 'auto',
		alignItems: 'center',
		marginTop: 'calc(50vh - 200px)',
		justifyContent: 'center',
		gap: '10px',

		'& button': {
			background: '#1976d2',
			color: 'white',

			'&:hover': {
				background: '#00649f',
			},
		},
	},
});

interface IProps {
	icon: React.JSX.Element;
	heading: string | React.JSX.Element;
	subtitle1?: string;
	subtitle2?: string;
	extra?: React.JSX.Element;
}

const Result: React.FC<IProps> = (props) => {
	const { icon, heading, subtitle1, subtitle2, extra } = props;

	const classes = useStyles();

	return (
		<Grid container direction='column' className={classes.container}>
			{icon}
			<Typography variant='h5'>{heading}</Typography>
			<Typography variant='subtitle1'>{subtitle1}</Typography>
			<Typography variant='subtitle1'>{subtitle2}</Typography>
			{extra}
		</Grid>
	);
};

export default Result;
