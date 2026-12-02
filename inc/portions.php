<?php
/**
 * Portions (products sold by weight, e.g. "min. 200 g / min. 500 g / min. 1 kg"): the owner may separate the values of
 * a product attribute with " / " instead of WooCommerce's "|". Before the attributes are saved, " / " (a slash with a
 * space on both sides, so "1/2 kg" stays as it is) is changed to " | " in the product editor.
 * The look of portions in the shop: site.css (Variations) and site.js (Weights); the "From" price: inc/woocommerce.php.
 */

defined( 'ABSPATH' ) || exit;

add_action( 'admin_footer-post.php', 'delicja_portions_admin_script' );
add_action( 'admin_footer-post-new.php', 'delicja_portions_admin_script' );

function delicja_portions_admin_script(): void {
	if ( 'product' !== get_post_type() ) {
		return;
	}
	?>
	<script>
	(() => {
		const fix = () => document.querySelectorAll('#product_attributes textarea[name^="attribute_values"]').forEach((field) => {
			const value = field.value.replace(/\s+\/\s+/g, ' | ');
			if (value !== field.value) {
				field.value = value;
			}
		});
		// Before "Save attributes" and before the product is saved (capture: ahead of WooCommerce's own handlers).
		document.addEventListener('click', (event) => {
			if (event.target.closest('.save_attributes, #publish, #save-post')) {
				fix();
			}
		}, true);
		document.addEventListener('submit', fix, true);
	})();
	</script>
	<?php
}
