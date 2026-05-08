"""Per-site dispatchers that call the matching PS recipe."""


def finalize_schedule_nfld(model_input: dict, context) -> dict:
    from ps_recipes.update_edit_nfld import UpdateScheduleModel

    model = UpdateScheduleModel()
    model.load({})
    return model.predict(model_input, context)


def finalize_schedule_wtby(model_input: dict, context) -> dict:
    from ps_recipes.update_edit_wtby import UpdateScheduleModel

    model = UpdateScheduleModel()
    model.load({})
    return model.predict(model_input, context)
