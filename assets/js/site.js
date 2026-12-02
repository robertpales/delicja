/* Delicja custom scripts. No jQuery. */

/* === Product card === */
// Once a product is in the cart, the card's "Add to cart" button turns into a stepper (− "2 in cart" +) with a
// "View cart" link below. The first click is WooCommerce's own AJAX add to cart (it also works without
// JavaScript, as a link); − and + change the quantity through WooCommerce's Store API. The mini cart in the
// header refreshes on the same events WooCommerce's blocks use.
(() => {
	const api = (document.querySelector('link[rel="https://api.w.org/"]')?.href || '/wp-json/') + 'wc/store/v1/cart';
	const cartUrl = window.wc_add_to_cart_params?.cart_url || '/cart/';
	let nonce = '';
	let items = new Map();

	const request = async (path = '', body = null) => {
		const response = await fetch(api + path, {
			method: body ? 'POST' : 'GET',
			credentials: 'same-origin',
			headers: body ? { 'Content-Type': 'application/json', Nonce: nonce } : {},
			body: body ? JSON.stringify(body) : null,
		});
		nonce = response.headers.get('Nonce') || nonce;
		const data = await response.json();
		if (!response.ok) {
			throw data;
		}
		return data;
	};

	const stepper = (button) => {
		const element = document.createElement('div');
		element.className = 'dl-stepper';
		element.innerHTML = '<button type="button" class="dl-stepper-minus" aria-label="Remove one"></button>'
			+ '<span class="dl-stepper-count" aria-live="polite"></span>'
			+ '<button type="button" class="dl-stepper-plus" aria-label="Add one more"></button>';
		button.after(element);
		return element;
	};

	const render = (wrapper) => {
		const button = wrapper.querySelector('.ajax_add_to_cart');
		if (!button) {
			return;
		}

		const quantity = items.get(Number(button.dataset.product_id))?.quantity || 0;
		const current = wrapper.querySelector('.dl-stepper');
		const link = wrapper.querySelector('.added_to_cart');
		if (!quantity) {
			button.hidden = false;
			button.classList.remove('added');
			current?.remove();
			link?.remove();
			return;
		}

		const element = current || stepper(button);
		element.querySelector('.dl-stepper-count').textContent = `${quantity} in cart`;
		button.hidden = true;
		if (!link) {
			element.insertAdjacentHTML('afterend', `<a href="${cartUrl}" class="added_to_cart wc_forward">View cart</a>`);
		}
	};

	const show = (cart) => {
		items = new Map(cart.items.map((item) => [item.id, item]));
		document.querySelectorAll('.dl-card-button').forEach(render);

		// The header's cart link (shown instead of the mini cart while the store is in Coming soon mode) gets a count.
		document.querySelectorAll('.wc-block-cart-link').forEach((link) => {
			let badge = link.querySelector('.dl-cart-count');
			if (!badge) {
				badge = document.createElement('span');
				badge.className = 'dl-cart-count';
				link.append(badge);
			}
			badge.textContent = cart.items_count || '';
			badge.hidden = !cart.items_count;
		});
	};

	const sync = () => request().then(show).catch(() => {});

	// Refresh the header mini cart, as WooCommerce's own blocks do after a change.
	const notify = (name) => {
		document.body.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { preserveCartData: false, dlCard: true } }));
	};

	document.addEventListener('click', async (event) => {
		const add = event.target.closest('.dl-card-button .ajax_add_to_cart');
		if (add) {
			// WooCommerce marks the button "added" when its AJAX request is done.
			const observer = new MutationObserver(() => {
				if (add.classList.contains('added') && !add.classList.contains('loading')) {
					observer.disconnect();
					sync();
				}
			});
			observer.observe(add, { attributes: true, attributeFilter: ['class'] });
			return;
		}

		const step = event.target.closest('.dl-stepper button');
		if (!step) {
			return;
		}

		const wrapper = step.closest('.dl-card-button');
		const id = Number(wrapper.querySelector('.ajax_add_to_cart')?.dataset.product_id);
		wrapper.classList.add('is-busy');
		try {
			if (!nonce) {
				show(await request());
			}
			const item = items.get(id);
			if (step.classList.contains('dl-stepper-plus')) {
				show(await request('/add-item', { id, quantity: 1 }));
				notify('wc-blocks_added_to_cart');
			} else if (item) {
				show(await (item.quantity > 1
					? request('/update-item', { key: item.key, quantity: item.quantity - 1 })
					: request('/remove-item', { key: item.key })));
				notify('wc-blocks_removed_from_cart');
			}
		} catch (error) {
			// For example not enough stock: show what is really in the cart.
			await sync();
		}
		wrapper.classList.remove('is-busy');
	});

	// The cart changed somewhere else (for example in the mini cart drawer).
	['wc-blocks_added_to_cart', 'wc-blocks_removed_from_cart'].forEach((name) => {
		document.body.addEventListener(name, (event) => {
			if (!event.detail?.dlCard) {
				sync();
			}
		});
	});

	// Products already in the cart show the stepper right away. WooCommerce sets this cookie while the cart has items.
	if (document.cookie.includes('woocommerce_items_in_cart=')) {
		sync();
	}

	// New cards were put on the page (the homepage category filter): give them their stepper too.
	document.addEventListener('dl:cards', () => {
		if (document.cookie.includes('woocommerce_items_in_cart=')) {
			sync();
		}
	});
})();

/* === Cart === */
// − and + next to the quantity fields on the cart page and the product page (inc/cart.php). They change the number as
// typing would; on the cart page the Elementor Cart widget then updates the cart by itself, and 0 removes the product.
document.addEventListener('click', (event) => {
	const button = event.target.closest('.dl-qty-button');
	const input = button?.parentElement.querySelector('input.qty');
	if (!input) {
		return;
	}

	const step = Number(input.step) || 1;
	const min = input.min === '' ? 0 : Number(input.min);
	const max = input.max === '' ? Infinity : Number(input.max);
	const value = (Number(input.value) || 0) + (button.classList.contains('dl-qty-plus') ? step : -step);
	input.value = Math.min(max, Math.max(min, value));
	input.dispatchEvent(new Event('input', { bubbles: true }));
	input.dispatchEvent(new Event('change', { bubbles: true }));
});

/* === Weights === */
// Products sold in fixed portions (variable products: "min. 200 g", "min. 500 g", "min. 1 kg") show each choice as a
// button instead of WooCommerce's drop-down. The drop-down stays in the page (hidden) and still drives WooCommerce's
// own variation script: a button sets its value and fires "change", as picking it would. Without JavaScript the
// drop-down shows as usual.
(() => {
	document.querySelectorAll('form.variations_form table.variations select').forEach((select) => {
		const group = document.createElement('div');
		group.className = 'dl-weights';
		group.setAttribute('role', 'radiogroup');
		const label = select.closest('tr')?.querySelector('label');
		if (label) {
			group.setAttribute('aria-label', label.textContent.trim());
		}

		const sync = () => {
			group.querySelectorAll('button').forEach((button) => {
				const on = button.dataset.value === select.value;
				button.setAttribute('aria-checked', on ? 'true' : 'false');
				button.disabled = !!select.querySelector(`option[value="${CSS.escape(button.dataset.value)}"]`)?.disabled;
			});
		};

		[...select.options].filter((option) => option.value).forEach((option) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'dl-weight';
			button.setAttribute('role', 'radio');
			button.dataset.value = option.value;
			button.textContent = option.textContent.trim();
			button.addEventListener('click', () => {
				select.value = option.value;
				select.dispatchEvent(new Event('change', { bubbles: true }));
				sync();
			});
			group.append(button);
		});

		select.classList.add('dl-weights-select');
		select.after(group);
		select.addEventListener('change', sync);
		select.closest('form')?.addEventListener('click', (event) => {
			if (event.target.closest('.reset_variations')) {
				setTimeout(sync);
			}
		});

		// One choice: pick it right away.
		if (group.children.length === 1 && !select.value) {
			group.firstElementChild.click();
		}
		sync();
	});
})();

/* === Checkout === */
// For delivery the price depends only on the postcode (inc/shipping.php), but WooCommerce updates the order summary
// only once the whole address is filled in. A changed postcode asks for the update at once; WooCommerce listens for it
// as a jQuery event.
document.addEventListener('change', (event) => {
	if (event.target.id === 'billing_postcode' && document.querySelector('input[name="dl_fulfilment"][value="delivery"]:checked')) {
		window.jQuery?.(document.body).trigger('update_checkout');
	}
});

/* === Free delivery === */
// Mini cart drawer: the bars "Add 359 kr. more for delivery" (minimum order, only while it is not reached) and "Add
// 230 kr. more for free delivery" above the subtotal (inc/shipping.php draws the same bars in the cart and the
// checkout). WooCommerce redraws the drawer, so the bars are put back and recounted whenever the footer appears or its
// subtotal changes.
(() => {
	const settings = window.dlFreeShipping;
	if (!settings) {
		return;
	}

	const api = (document.querySelector('link[rel="https://api.w.org/"]')?.href || '/wp-json/') + 'wc/store/v1/cart';
	let subtotal = null;
	let timer = 0;

	const money = (amount, totals) => {
		const [whole, fraction] = amount.toFixed(totals.currency_minor_unit).split('.');
		const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, totals.currency_thousand_separator);
		const number = fraction ? grouped + totals.currency_decimal_separator + fraction : grouped;
		return `<span class="amount">${totals.currency_prefix}${number}${totals.currency_suffix}</span>`;
	};

	const bar = (percent, label, text, done) => `<div class="dl-free-shipping${done ? ' is-free' : ''}">`
		+ `<div class="dl-free-shipping-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="${label}"><div class="dl-free-shipping-fill" style="--dl-progress: ${percent}%"></div></div>`
		+ `<p class="dl-free-shipping-text">${text}</p></div>`;

	const draw = async (footer) => {
		const response = await fetch(api, { credentials: 'same-origin' });
		const totals = (await response.json()).totals;
		const unit = 10 ** totals.currency_minor_unit;
		const items = (Number(totals.total_items) + Number(totals.total_items_tax)) / unit;
		const goods = items - (Number(totals.total_discount) + Number(totals.total_discount_tax)) / unit;

		let html = '';
		if (settings.minimum && goods < settings.minimum) {
			const percent = Math.min(100, Math.round((goods / settings.minimum) * 100));
			const text = settings.minimumText.replace('%1$s', money(settings.minimum, totals)).replace('%2$s', money(settings.minimum - goods, totals));
			html += bar(percent, settings.minimumLabel, text, false);
		}
		if (settings.threshold) {
			const total = settings.ignoreDiscounts ? items : goods;
			const remaining = Math.max(0, settings.threshold - total);
			const percent = Math.min(100, Math.round((total / settings.threshold) * 100));
			html += bar(percent, settings.label, remaining > 0 ? settings.missing.replace('%s', money(remaining, totals)) : settings.reached, remaining <= 0);
		}

		const box = footer.querySelector('.dl-delivery-bars') || document.createElement('div');
		box.className = 'dl-delivery-bars';
		box.innerHTML = html;
		footer.prepend(box);
	};

	new MutationObserver(() => {
		const footer = document.querySelector('.wc-block-mini-cart__footer');
		const value = footer?.querySelector('.wc-block-mini-cart__footer-subtotal .wc-block-components-totals-item__value')?.textContent;
		if (!footer || (footer.querySelector('.dl-delivery-bars') && value === subtotal)) {
			return;
		}

		subtotal = value;
		clearTimeout(timer);
		timer = setTimeout(() => draw(footer), 150);
	}).observe(document.body, { childList: true, subtree: true, characterData: true });
})();

/* === Dropdowns === */
// The language list in the header (inc/header.php) and the sorting in the shop bar (inc/woocommerce.php) are
// <details>: close them on a click elsewhere or with Escape.
document.addEventListener('click', (event) => {
	document.querySelectorAll('.dl-lang[open], .dl-sort[open]').forEach((list) => {
		if (!list.contains(event.target)) {
			list.open = false;
		}
	});
});
document.addEventListener('keydown', (event) => {
	if (event.key === 'Escape') {
		document.querySelectorAll('.dl-lang[open], .dl-sort[open]').forEach((list) => {
			list.open = false;
		});
	}
});

/* === Shop === */
// The small category tiles above the product grid (Products Archive template): the category being viewed is marked,
// and on narrow screens its tile is scrolled into view.
document.querySelectorAll('.dl-shop-cats .dl-cat-label a').forEach((link) => {
	if (new URL(link.href).pathname !== location.pathname) {
		return;
	}
	const tile = link.closest('.dl-cat');
	tile?.classList.add('is-current');
	link.setAttribute('aria-current', 'page');
	const row = tile?.closest('.elementor-loop-container');
	if (tile && row && row.scrollWidth > row.clientWidth) {
		const box = tile.getBoundingClientRect();
		row.scrollLeft += box.left - row.getBoundingClientRect().left - (row.clientWidth - box.width) / 2;
	}
});

/* === Category row === */
// The homepage category tiles are one row that scrolls sideways (site.css, Categories). On a phone it is swiped; on a
// computer two round arrows at its ends move it by a few tiles, and hide at the start and the end.
document.querySelectorAll('.dl-cats-wrap').forEach((wrap) => {
	const row = wrap.querySelector('.dl-cats:not(.dl-cats--all) .elementor-loop-container');
	if (!row) {
		return;
	}

	const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
	const arrows = document.createElement('div');
	arrows.className = 'dl-cats-arrows';
	arrows.innerHTML = `<button type="button" class="dl-cats-arrow" data-step="-1" aria-label="Previous categories">${icon('M15 18l-6-6 6-6')}</button>`
		+ `<button type="button" class="dl-cats-arrow" data-step="1" aria-label="More categories">${icon('M9 18l6-6-6-6')}</button>`;
	row.closest('.dl-cats').append(arrows);
	const [prev, next] = arrows.querySelectorAll('button');

	const update = () => {
		prev.disabled = row.scrollLeft < 4;
		next.disabled = row.scrollLeft + row.clientWidth > row.scrollWidth - 4;
	};
	arrows.addEventListener('click', (event) => {
		const button = event.target.closest('.dl-cats-arrow');
		if (button) {
			row.scrollBy({ left: Number(button.dataset.step) * row.clientWidth * 0.75 });
		}
	});
	row.addEventListener('scroll', update, { passive: true });
	window.addEventListener('resize', update);
	update();
});

/* === Category filter === */
// The category chips above "Customer favourites" on the homepage filter the products right there: a chip loads its
// category page in the background and shows that page's product cards in place of the favourites; the first chip
// (all products) brings the favourites back. Without JavaScript the chips stay plain links to the categories.
(() => {
	const chips = document.querySelector('.dl-section--favourites .dl-chips');
	const grid = document.querySelector('.dl-section--favourites .dl-products--favourites .elementor-loop-container');
	if (!chips || !grid) {
		return;
	}

	const original = grid.innerHTML;
	const pages = new Map();
	const first = chips.querySelector('.dl-chip a');

	const load = async (url) => {
		if (!pages.has(url)) {
			pages.set(url, fetch(url, { credentials: 'same-origin' })
				.then((response) => (response.ok ? response.text() : Promise.reject(response)))
				.then((html) => {
					const page = new DOMParser().parseFromString(html, 'text/html');
					return [...page.querySelectorAll('.dl-products--grid .elementor-loop-container > .e-loop-item')]
						.map((item) => item.outerHTML).join('');
				}));
		}
		return pages.get(url);
	};

	chips.addEventListener('click', async (event) => {
		const link = event.target.closest('.dl-chip a');
		if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button) {
			return;
		}
		event.preventDefault();

		chips.querySelectorAll('.dl-chip').forEach((chip) => {
			const active = chip.contains(link);
			chip.classList.toggle('is-active', active);
			chip.querySelector('a')?.toggleAttribute('aria-current', active);
		});

		grid.classList.add('is-loading');
		try {
			const items = link === first ? original : await load(link.href);
			if (!items) {
				throw new Error('No products');
			}
			grid.innerHTML = items;
			grid.scrollLeft = 0;
			document.dispatchEvent(new CustomEvent('dl:cards'));
		} catch (error) {
			// The category page could not be read: go there instead.
			window.location.href = link.href;
		}
		grid.classList.remove('is-loading');
	});
})();

/* === Picture reveal === */
// A photo in an Elementor Hotspot widget (one hotspot per thing in the photo) and a hidden Image widget with the same
// photo after a change, aligned. Nothing moves until the mouse is on a hotspot (a tap on phones): the changed photo
// shows only around that hotspot (a layer per hotspot, class <prefix>--<hotspot id>, mask in the page CSS), the rest
// of the photo dims a little (class is-focus on the container) and the tooltip tells the story.
const delicjaReveal = (art, scene, after, prefix, source = null) => {
	const changed = art?.querySelector(after + ' img');
	const spots = art ? [...art.querySelectorAll(scene + ' .e-hotspot')] : [];
	if (!changed || !spots.length) {
		return;
	}
	const picture = source || changed;

	const layers = spots.map((spot) => {
		const key = [...spot.classList].find((name) => name.startsWith('elementor-repeater-item-'))?.slice(24);
		const layer = document.createElement('div');
		layer.className = 'dl-reveal-layer ' + prefix + ' ' + prefix + '--' + key;
		const copy = picture.cloneNode();
		copy.removeAttribute('fetchpriority');
		copy.removeAttribute('loading');
		copy.alt = '';
		layer.append(copy);
		spots[0].before(layer);
		return layer;
	});

	const show = (index) => {
		layers.forEach((layer, i) => layer.classList.toggle('is-on', i === index));
		art.classList.toggle('is-focus', index > -1);
	};

	// Safari reports a tap's click as a mouse click: take the pointer type from the pointerdown before it.
	let pointer = 'mouse';
	spots.forEach((spot, index) => {
		spot.addEventListener('pointerdown', (event) => {
			pointer = event.pointerType;
		});
		spot.addEventListener('pointerenter', (event) => event.pointerType === 'mouse' && show(index));
		spot.addEventListener('pointerleave', (event) => event.pointerType === 'mouse' && show(-1));
		spot.addEventListener('click', () => {
			if (pointer !== 'mouse') {
				show(layers[index].classList.contains('is-on') ? -1 : index);
			}
		});
	});
};

/* === Hero === */
// Homepage hero: a table with Polish food. On a product its story shows and the product changes: the doughnut gets
// a bite, the glass of milk is half drunk, a wedge is cut out of an apple (Picture reveal; masks in home.css).
// Versions to compare, until one is chosen: ?hero=stories (story only), ?hero=bites (change only), default both.
(() => {
	const hero = document.querySelector('.dl-hero');
	const art = hero?.querySelector('.dl-hero-art');
	if (!art) {
		return;
	}

	const version = new URLSearchParams(location.search).get('hero') || 'both';
	hero.dataset.dlHero = version;
	// The story-only version keeps the product as it is: it stays bright while the rest dims.
	const source = version === 'stories' ? art.querySelector('.dl-hero-scene .elementor-widget-container > img') : null;
	delicjaReveal(art, '.dl-hero-scene', '.dl-hero-scene-after', 'dl-hero-after', source);
})();

/* === Contact === */
// Contact page: the shop front. Each spot is a way to Delicja: come in (the door opens), stay for coffee (coffee and
// cake appear in the window), shop (the shelves fill up), or get it delivered (a bike with a box arrives).
// Picture reveal; masks in contact.css.
delicjaReveal(document.querySelector('.dl-contact-art'), '.dl-contact-shop', '.dl-contact-shop-after', 'dl-shop-after');

/* === About story === */
// About us, "It all starts with a taste": a red-and-white baker's twine runs from each chapter photo to the next,
// like photos strung on a line, zigzagging between the left and the right column. One SVG behind the photos; each
// piece draws itself when the next photo scrolls into view. Only where the photos sit side by side (782 px and up).
(() => {
	const story = document.querySelector('.dl-about-story');
	const photos = story ? [...story.querySelectorAll('.dl-chapter .dl-about-photo')] : [];
	if (photos.length < 2) {
		return;
	}

	const ns = 'http://www.w3.org/2000/svg';
	const make = (name, attributes = {}) => {
		const element = document.createElementNS(ns, name);
		Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
		return element;
	};

	const svg = make('svg', { class: 'dl-twine', 'aria-hidden': 'true' });
	const pieces = photos.slice(1).map((photo, index) => {
		const id = 'dl-twine-' + index;
		const reveal = make('path', { class: 'dl-twine-reveal', pathLength: '1' });
		const mask = make('mask', { id, maskUnits: 'userSpaceOnUse' });
		const group = make('g', { mask: 'url(#' + id + ')' });
		const base = make('path', { class: 'dl-twine-base' });
		const stripe = make('path', { class: 'dl-twine-stripe' });
		mask.append(reveal);
		group.append(base, stripe);
		svg.append(mask, group);
		return { mask, group, paths: [reveal, base, stripe] };
	});
	story.prepend(svg);

	const wide = matchMedia('(min-width: 782px)');
	const draw = () => {
		svg.style.display = wide.matches ? '' : 'none';
		if (!wide.matches) {
			return;
		}
		const box = story.getBoundingClientRect();
		svg.setAttribute('width', box.width);
		svg.setAttribute('height', box.height);
		pieces.forEach((piece, index) => {
			const from = photos[index].getBoundingClientRect();
			const to = photos[index + 1].getBoundingClientRect();
			const x1 = from.left + from.width / 2 - box.left;
			const y1 = from.bottom - box.top - 40;
			const x2 = to.left + to.width / 2 - box.left;
			const y2 = to.top - box.top + 16;
			const drop = Math.max(150, (y2 - y1) * 0.6 + 150);
			const d = `M${x1} ${y1}C${x1} ${y1 + drop} ${x2} ${y2 - drop} ${x2} ${y2}`;
			piece.paths.forEach((path) => path.setAttribute('d', d));
			['x', 'y'].forEach((key) => piece.mask.setAttribute(key, 0));
			piece.mask.setAttribute('width', box.width);
			piece.mask.setAttribute('height', box.height);
		});
	};

	new ResizeObserver(draw).observe(story);
	wide.addEventListener('change', draw);

	// The chapter number stamps press in as their chapter scrolls into view.
	const chapters = [...story.querySelectorAll('.dl-chapter')];
	chapters.forEach((chapter) => chapter.classList.add('is-waiting'));

	const observer = new IntersectionObserver((entries) => {
		entries.forEach((entry) => {
			if (!entry.isIntersecting) {
				return;
			}
			if (entry.target.classList.contains('dl-chapter')) {
				entry.target.classList.replace('is-waiting', 'is-in');
			} else {
				pieces[photos.indexOf(entry.target) - 1]?.mask.classList.add('is-drawn');
			}
			observer.unobserve(entry.target);
		});
	}, { threshold: 0.25 });
	photos.slice(1).forEach((photo) => observer.observe(photo));
	chapters.forEach((chapter) => observer.observe(chapter));
})();


/* === Live search === */
// Results under the header search field while typing (WooCommerce Store API, read-only, no login). Texts and the
// endpoint come from inc/search.php (window.dlSearch). Enter without a chosen result opens the full results page.
// Matching categories and information pages (window.dlSearch.links, matched as in delicja_search_link_matches())
// come first.
(() => {
	const input = document.querySelector('.dl-header-search input[name="s"]');
	const settings = window.dlSearch;
	if (!input || !settings) {
		return;
	}
	const form = input.form;
	const panel = document.createElement('div');
	panel.className = 'dl-live';
	panel.id = 'dl-live';
	panel.hidden = true;
	form.append(panel);

	input.setAttribute('role', 'combobox');
	input.setAttribute('aria-autocomplete', 'list');
	input.setAttribute('aria-expanded', 'false');
	input.setAttribute('aria-controls', panel.id);
	input.setAttribute('autocomplete', 'off');

	let timer = 0;
	let request = null;
	let active = -1;

	const escape = (text) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
	const highlight = (name, query) => {
		const safe = escape(name);
		const words = query.trim().split(/\s+/).filter((word) => word.length > 1).map((word) => escape(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
		return words.length ? safe.replace(new RegExp(`(${words.join('|')})`, 'gi'), '<mark>$1</mark>') : safe;
	};
	const options = () => [...panel.querySelectorAll('.dl-live-item, .dl-live-all')];
	const normalize = (text) => text.toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
		.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
	const quote = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const links = (query) => {
		const search = normalize(query);
		return (settings.links || []).filter((link) => link.terms.some((term, i) => (search.length >= (i ? 3 : 2) && new RegExp(`(^|\\s)${quote(search)}`).test(term))
			|| (term.length >= 3 && new RegExp(`(^|\\s)${quote(term)}(\\s|$)`).test(search))));
	};

	const close = () => {
		panel.hidden = true;
		input.setAttribute('aria-expanded', 'false');
		input.removeAttribute('aria-activedescendant');
		active = -1;
	};

	const select = (index) => {
		const list = options();
		list.forEach((option) => option.classList.remove('is-active'));
		active = list.length ? (index + list.length) % list.length : -1;
		if (active >= 0) {
			list[active].classList.add('is-active');
			input.setAttribute('aria-activedescendant', list[active].id);
		}
	};

	const render = (query, products, total) => {
		const url = `${form.action}?${new URLSearchParams({ s: query, post_type: 'product' })}`;
		const found = links(query);
		const pages = found.length ? `<ul class="dl-live-list dl-live-links" role="listbox" aria-label="${escape(settings.linksLabel)}">${found.map((link, index) => `
				<li role="presentation"><a class="dl-live-item dl-live-link" id="dl-live-link-${index}" role="option" href="${escape(link.url)}">
					<span class="dl-live-type">${escape(link.type)}</span>
					<span class="dl-live-name">${highlight(link.name, query)}</span>
				</a></li>`).join('')}</ul>` : '';
		if (!products.length) {
			panel.innerHTML = pages || `<p class="dl-live-empty">${escape(settings.empty)}</p>`;
		} else {
			panel.innerHTML = pages + `<ul class="dl-live-list" role="listbox" aria-label="${escape(settings.label)}">${products.map((product, index) => `
				<li role="presentation"><a class="dl-live-item" id="dl-live-${index}" role="option" href="${escape(product.permalink)}">
					<img class="dl-live-image" src="${escape(product.images[0]?.thumbnail || settings.placeholder)}" alt="" width="48" height="48" loading="lazy">
					<span class="dl-live-name">${highlight(product.name, query)}</span>
					<span class="dl-live-price">${product.price_html}</span>
				</a></li>`).join('')}</ul>
				<a class="dl-live-all" id="dl-live-all" role="option" href="${escape(url)}">${escape(settings.all.replace('%d', total))}</a>`;
		}
		panel.hidden = false;
		input.setAttribute('aria-expanded', 'true');
		active = -1;
	};

	const search = () => {
		const query = input.value.trim();
		if (query.length < 2) {
			close();
			return;
		}
		request?.abort();
		request = new AbortController();
		fetch(`${settings.endpoint}?${new URLSearchParams({ search: query, per_page: 6 })}`, { signal: request.signal })
			.then((response) => Promise.all([response.json(), Number(response.headers.get('X-WP-Total')) || 0]))
			.then(([products, total]) => {
				if (input.value.trim() === query && Array.isArray(products)) {
					render(query, products, total || products.length);
				}
			})
			.catch(() => {});
	};

	input.addEventListener('input', () => {
		clearTimeout(timer);
		timer = setTimeout(search, 250);
	});

	input.addEventListener('focus', () => {
		if (panel.innerHTML && input.value.trim().length > 1) {
			panel.hidden = false;
			input.setAttribute('aria-expanded', 'true');
		}
	});

	input.addEventListener('keydown', (event) => {
		if (panel.hidden) {
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			select(active + (event.key === 'ArrowDown' ? 1 : -1));
		} else if (event.key === 'Enter' && active >= 0) {
			event.preventDefault();
			options()[active].click();
		} else if (event.key === 'Escape') {
			close();
		}
	});

	document.addEventListener('click', (event) => {
		if (!form.contains(event.target)) {
			close();
		}
	});
})();
