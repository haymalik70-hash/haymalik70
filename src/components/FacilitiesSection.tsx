export function FacilitiesSection() {
  return (
    <section className="py-8 lg:py-10 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between bg-slate-50 border border-slate-200 rounded-xl p-6 transition-colors hover:border-slate-300 space-y-2">
            <p className="text-xs font-medium text-teal-800">
              01. غرف الفحص والتشخيص ومعمل التحاليل · الباطنة والجراحة والنساء
            </p>
            <h3 className="font-display text-xl font-bold text-slate-900">
              تجهيزات تشخيصية دقيقة ومعمل تحاليل متكامل
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              تضم أجنحة الباطنة والجراحة والجلدية والرمد والنساء وتنظيم الأسرة وحدات فحص
              حديثة، معمل التحاليل الطبية الشاملة، سونار رقمي، ومعايير تعقيم معتمدة.
            </p>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-between bg-slate-50 border border-slate-200 rounded-xl p-6 transition-colors hover:border-slate-300 space-y-2">
            <p className="text-xs font-medium text-teal-800">
              02. التأهيل الحركي وطب الأسنان · العظام والعلاج الطبيعي
            </p>
            <h3 className="font-display text-xl font-bold text-slate-900">
              برامج علاجية متكاملة بإشراف مباشر من الأطباء
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              ربط مباشر بين عيادة العظام وقسم العلاج الطبيعي لتنسيق جلسات التأهيل بدقة،
              بالإضافة إلى عيادة أسنان مجهزة بأحدث أجهزة التعقيم والتصوير.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
