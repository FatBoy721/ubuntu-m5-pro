// SPDX-License-Identifier: GPL-2.0-only
/* TEST ONLY: give the running device tree's camera node the apple,ane link upstream added later. */
#include <linux/module.h>
#include <linux/of.h>
#include <linux/slab.h>
static struct device_node *isp, *ane;
static struct property *prop, *cfg;
static __be32 cfg_val[2];
static int __init l_init(void)
{
	__be32 *v;
	int err;

	isp = of_find_compatible_node(NULL, NULL, "apple,t6050-isp");
	ane = of_find_compatible_node(NULL, NULL, "apple,t6050-ane");
	if (!isp || !ane || of_property_present(isp, "apple,ane"))
		return -ENODEV;
	if (!ane->phandle) {
		if (of_find_node_by_phandle(0x7ffffff0))
			return -EEXIST;
		ane->phandle = 0x7ffffff0;
	}
	if (of_find_node_by_phandle(ane->phandle) != ane)
		return -ENXIO;
	prop = kzalloc(sizeof(*prop), GFP_KERNEL);
	v = kzalloc(sizeof(*v), GFP_KERNEL);
	if (!prop || !v)
		return -ENOMEM;
	*v = cpu_to_be32(ane->phandle);
	prop->name = kstrdup("apple,ane", GFP_KERNEL);
	prop->length = sizeof(*v);
	prop->value = v;
	err = of_add_property(isp, prop);
	cfg = kzalloc(sizeof(*cfg), GFP_KERNEL);
	if (!err && cfg) {
		__be32 *c = kzalloc(sizeof(cfg_val), GFP_KERNEL);

		if (c) {
			c[0] = cpu_to_be32(8);
			c[1] = cpu_to_be32(7);
			cfg->name = kstrdup("apple,mlvnr-sensor-config", GFP_KERNEL);
			cfg->length = sizeof(cfg_val);
			cfg->value = c;
			err = of_add_property(isp, cfg);
		}
	}
	pr_info("anelink: %pOF -> %pOF phandle %u: %d\n", isp, ane, ane->phandle, err);
	return err;
}
static void __exit l_exit(void)
{
	/* the removed property stays on the node's dead list, so its memory is kept */
	of_remove_property(isp, cfg);
	of_remove_property(isp, prop);
}
module_init(l_init);
module_exit(l_exit);
MODULE_LICENSE("GPL");
MODULE_DESCRIPTION("test link from isp to ane");
