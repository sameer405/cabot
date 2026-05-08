import React from 'react';
import { X, TrendingDown, Calendar, MapPin, Tag } from 'lucide-react';
import { Changeovers } from '../types';

interface ChangeoverModalProps {
	show: boolean;
	onClose: () => void;
	changeovers: Changeovers;
}

const ChangeoverModal: React.FC<ChangeoverModalProps> = ({ show, onClose, changeovers }) => {
	if (!show) return null;

	return (
		<div
			className='fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[101]'
			onClick={onClose}
		>
			<div
				className='bg-white rounded-lg shadow-xl w-[700px] max-h-[90vh] overflow-hidden flex flex-col'
				onClick={(e) => e.stopPropagation()}
			>
				<div className='p-5 border-b border-gray-200 flex items-center justify-between bg-gradient-to-r from-gray-50 to-white'>
					<h3 className='font-bold text-lg text-gray-900'>Changeover Analysis</h3>
					<button
						onClick={onClose}
						className='text-gray-400 hover:text-gray-600 transition-colors'
						style={{ cursor: 'pointer' }}
					>
						<X size={20} />
					</button>
				</div>
				<div className='p-5 space-y-5 overflow-y-auto flex-1'>
					{/* Summary Stats */}
					<div className='grid grid-cols-3 gap-4'>
						<div className='bg-blue-50 rounded-lg p-4 border border-blue-100'>
							<div className='text-xs text-blue-600 font-medium mb-1'>Total Changeovers</div>
							<div className='text-2xl font-bold text-blue-700'>{changeovers.total}</div>
							<div className='text-xs text-blue-500 mt-1'>Monthly</div>
						</div>
						<div className='bg-green-50 rounded-lg p-4 border border-green-100'>
							<div className='text-xs text-green-600 font-medium mb-1 flex items-center gap-1'>
								<Calendar size={12} />
								Per Day
							</div>
							<div className='text-2xl font-bold text-green-700'>{changeovers.perDay.toFixed(2)}</div>
							<div className='text-xs text-green-500 mt-1'>Average</div>
						</div>
						<div className='bg-purple-50 rounded-lg p-4 border border-purple-100'>
							<div className='text-xs text-purple-600 font-medium mb-1 flex items-center gap-1'>
								<Calendar size={12} />
								Per Month
							</div>
							<div className='text-2xl font-bold text-purple-700'>{changeovers.perMonth.toFixed(2)}</div>
							<div className='text-xs text-purple-500 mt-1'>Average</div>
						</div>
					</div>

					{/* Breakdown Tables - By Location, By Day, By Style */}
					<div className='space-y-4'>
						{/* By Location Table */}
						{Object.keys(changeovers.byLocation).length > 0 && (
							<div className='border border-gray-200 rounded-lg overflow-hidden'>
								<div className='bg-gray-50 px-4 py-2 border-b border-gray-200 flex items-center gap-2'>
									<MapPin size={16} className='text-gray-600' />
									<h4 className='text-sm font-semibold text-gray-700'>By Location</h4>
								</div>
								<div className='overflow-x-auto'>
									<table className='w-full'>
										<thead className='bg-gray-50'>
											<tr>
												<th className='px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Location
												</th>
												<th className='px-4 py-2 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Count
												</th>
												<th className='px-4 py-2 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Percentage
												</th>
											</tr>
										</thead>
										<tbody className='bg-white divide-y divide-gray-200'>
											{Object.entries(changeovers.byLocation)
												.sort(([, a], [, b]) => b - a)
												.map(([location, count]) => {
													const percentage =
														changeovers.total > 0
															? ((count / changeovers.total) * 100).toFixed(1)
															: '0.0';
													return (
														<tr
															key={location}
															className='hover:bg-gray-50 transition-colors'
														>
															<td className='px-4 py-2 text-sm text-gray-900'>
																{location}
															</td>
															<td className='px-4 py-2 text-sm font-semibold text-gray-900 text-right'>
																{count}
															</td>
															<td className='px-4 py-2 text-sm text-gray-600 text-right'>
																{percentage}%
															</td>
														</tr>
													);
												})}
										</tbody>
									</table>
								</div>
							</div>
						)}

						{/* By Day Table */}
						{Object.keys(changeovers.byDay).length > 0 && (
							<div className='border border-gray-200 rounded-lg overflow-hidden'>
								<div className='bg-gray-50 px-4 py-2 border-b border-gray-200 flex items-center gap-2'>
									<Calendar size={16} className='text-gray-600' />
									<h4 className='text-sm font-semibold text-gray-700'>By Day</h4>
								</div>
								<div className='overflow-x-auto max-h-64 overflow-y-auto'>
									<table className='w-full'>
										<thead className='bg-gray-50 sticky top-0'>
											<tr>
												<th className='px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Date
												</th>
												<th className='px-4 py-2 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Count
												</th>
												<th className='px-4 py-2 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Percentage
												</th>
											</tr>
										</thead>
										<tbody className='bg-white divide-y divide-gray-200'>
											{Object.entries(changeovers.byDay)
												.sort(([a], [b]) => a.localeCompare(b))
												.map(([day, count]) => {
													const percentage =
														changeovers.total > 0
															? ((count / changeovers.total) * 100).toFixed(1)
															: '0.0';
													const date = new Date(day);
													return (
														<tr key={day} className='hover:bg-gray-50 transition-colors'>
															<td className='px-4 py-2 text-sm text-gray-900'>
																{date.toLocaleDateString('en-US', {
																	weekday: 'short',
																	month: 'short',
																	day: 'numeric',
																})}
															</td>
															<td className='px-4 py-2 text-sm font-semibold text-gray-900 text-right'>
																{count}
															</td>
															<td className='px-4 py-2 text-sm text-gray-600 text-right'>
																{percentage}%
															</td>
														</tr>
													);
												})}
										</tbody>
									</table>
								</div>
							</div>
						)}

						{/* By Style Table */}
						{Object.keys(changeovers.byStyle).length > 0 && (
							<div className='border border-gray-200 rounded-lg overflow-hidden'>
								<div className='bg-gray-50 px-4 py-2 border-b border-gray-200 flex items-center gap-2'>
									<Tag size={16} className='text-gray-600' />
									<h4 className='text-sm font-semibold text-gray-700'>By Style</h4>
								</div>
								<div className='overflow-x-auto max-h-64 overflow-y-auto'>
									<table className='w-full'>
										<thead className='bg-gray-50 sticky top-0'>
											<tr>
												<th className='px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Style
												</th>
												<th className='px-4 py-2 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Count
												</th>
												<th className='px-4 py-2 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider'>
													Percentage
												</th>
											</tr>
										</thead>
										<tbody className='bg-white divide-y divide-gray-200'>
											{Object.entries(changeovers.byStyle)
												.sort(([, a], [, b]) => b - a)
												.map(([style, count]) => {
													const percentage =
														changeovers.total > 0
															? ((count / changeovers.total) * 100).toFixed(1)
															: '0.0';
													return (
														<tr key={style} className='hover:bg-gray-50 transition-colors'>
															<td className='px-4 py-2 text-sm text-gray-900'>
																{style || 'Unknown'}
															</td>
															<td className='px-4 py-2 text-sm font-semibold text-gray-900 text-right'>
																{count}
															</td>
															<td className='px-4 py-2 text-sm text-gray-600 text-right'>
																{percentage}%
															</td>
														</tr>
													);
												})}
										</tbody>
									</table>
								</div>
							</div>
						)}
					</div>

					{/* Changeover Type Breakdown */}
					<div className='border border-gray-200 rounded-lg overflow-hidden'>
						<div className='bg-gray-50 px-4 py-2 border-b border-gray-200'>
							<h4 className='text-sm font-semibold text-gray-700'>Changeover Type Breakdown</h4>
						</div>
						<div className='p-4 space-y-4 bg-white'>
							<div>
								<div className='flex justify-between items-center mb-2'>
									<span className='text-sm font-medium text-gray-700'>Style Changeovers</span>
									<span className='font-bold text-red-600'>{changeovers.style}</span>
								</div>
								<div className='w-full bg-gray-200 rounded-full h-2.5'>
									<div
										className='bg-red-500 h-2.5 rounded-full transition-all duration-300'
										style={{
											width: `${changeovers.total > 0 ? (changeovers.style / changeovers.total) * 100 : 0}%`,
										}}
									></div>
								</div>
								<div className='text-xs text-gray-500 mt-1'>
									{changeovers.total > 0
										? ((changeovers.style / changeovers.total) * 100).toFixed(1)
										: 0}
									% of total
								</div>
							</div>

							<div>
								<div className='flex justify-between items-center mb-2'>
									<span className='text-sm font-medium text-gray-700'>Color Changeovers</span>
									<span className='font-bold text-orange-600'>{changeovers.color}</span>
								</div>
								<div className='w-full bg-gray-200 rounded-full h-2.5'>
									<div
										className='bg-orange-500 h-2.5 rounded-full transition-all duration-300'
										style={{
											width: `${changeovers.total > 0 ? (changeovers.color / changeovers.total) * 100 : 0}%`,
										}}
									></div>
								</div>
								<div className='text-xs text-gray-500 mt-1'>
									{changeovers.total > 0
										? ((changeovers.color / changeovers.total) * 100).toFixed(1)
										: 0}
									% of total
								</div>
							</div>

							<div>
								<div className='flex justify-between items-center mb-2'>
									<span className='text-sm font-medium text-gray-700'>Size Changeovers</span>
									<span className='font-bold text-yellow-600'>{changeovers.size}</span>
								</div>
								<div className='w-full bg-gray-200 rounded-full h-2.5'>
									<div
										className='bg-yellow-500 h-2.5 rounded-full transition-all duration-300'
										style={{
											width: `${changeovers.total > 0 ? (changeovers.size / changeovers.total) * 100 : 0}%`,
										}}
									></div>
								</div>
								<div className='text-xs text-gray-500 mt-1'>
									{changeovers.total > 0
										? ((changeovers.size / changeovers.total) * 100).toFixed(1)
										: 0}
									% of total
								</div>
							</div>
						</div>
					</div>

					{/* Optimization Suggestion */}
					<div className='bg-green-50 border border-green-200 rounded-lg p-4'>
						<div className='flex items-center gap-2 text-green-700'>
							<TrendingDown size={18} />
							<span className='text-sm font-semibold'>Optimization Potential</span>
						</div>
						<p className='text-xs text-green-600 mt-1 ml-7'>
							Could reduce changeovers by optimizing schedule sequencing
						</p>
					</div>
				</div>
			</div>
		</div>
	);
};

export default React.memo(ChangeoverModal);
