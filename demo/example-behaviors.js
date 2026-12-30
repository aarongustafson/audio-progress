const root0 = document
	.getElementById('attribute-example')
	?.querySelector(
		':scope > .code-demo-pair > .demo, :scope > .code-demo-pair > tabbed-interface[data-demo-tabs] > .demo',
	);
if (root0) {
	import('../examples/attribute/behavior.js')
		.then(({ mount: mount0 }) => {
			if (root0.isConnected) mount0(root0);
		})
		.catch((error) =>
			console.error(
				'Example behavior could not load:',
				'attribute-example',
				error,
			),
		);
}
const root1 = document
	.getElementById('local-file')
	?.querySelector(
		':scope > .code-demo-pair > .demo, :scope > .code-demo-pair > tabbed-interface[data-demo-tabs] > .demo',
	);
if (root1) {
	import('../examples/local/behavior.js')
		.then(({ mount: mount1 }) => {
			if (root1.isConnected) mount1(root1);
		})
		.catch((error) =>
			console.error(
				'Example behavior could not load:',
				'local-file',
				error,
			),
		);
}
