from . import milk_closing_views
from .offline_views import OfflineHealthRecordViewSet
from .semen_collection_api import ReprodutoresView, SemenCollectionViewSet
from .cattle_improvement_api import CattleOperationsView, CattleOperationMobileDetailView, CattleOccurrenceMobileResolutionView
from django.urls import path, include, re_path
from rest_framework.routers import DefaultRouter
from .views import (
    AnimalBatchViewSet, AnimalViewSet, MatingViewSet,
    PregnancyViewSet, BirthViewSet, LitterViewSet,
    ReproductionDashboardView, SpeciesSummaryView, IncubationViewSet,
    MarrasView, MatrizesView, GestacoesView, MaternidadeView,
    CrecheView, CrescimentoView, EngordaView, SwinePhaseMobileDetailView,
    VaccinationRecordViewSet, WeightRecordViewSet,
    ClinicalRecordViewSet, AcknowledgeOperationalAlertView, HealthRecordViewSet
)

from .cattle_views import (
    DairyReproductionView,
    CattleOverviewView, CattleDairyOverviewView, CattleAnimalViewSet, CattleBatchViewSet,
    CattlePastureViewSet, CattleGrazingViewSet, CattleMilkViewSet, CattleMilkDailyTotalViewSet, CattleFeedViewSet,
    CattleManagementViewSet, CattleAgendaView, CattleFeedPlanViewSet, CattleDailyFeedingView, CattleTroughReadingViewSet,
)

from .milk_tank_api import MilkTankViewSet, MilkTankMovementViewSet, MilkTankQualityViewSet
from .dairy_worksheet_api import DairyWorksheetView, DairyWorksheetReceiptView
from .dairy_feeding_api import DairyFeedingView, DairyFeedingCancellationView
from .dairy_reports_api import DairyReportView
from .dairy_sales import DairySaleDetailView, DairySalesView

from .semen_sales import SemenSalesView

router = DefaultRouter()
router.register(r"cattle/milk-tanks", MilkTankViewSet, basename="milk-tank")
router.register(r"cattle/milk-tank-movements", MilkTankMovementViewSet, basename="milk-tank-movement")
router.register(r"cattle/milk-tank-quality", MilkTankQualityViewSet, basename="milk-tank-quality")
router.register(r'batches', AnimalBatchViewSet, basename='animalbatch')
router.register(r'animals', AnimalViewSet, basename='animal')
router.register(r'matings', MatingViewSet, basename='mating')
router.register(r'pregnancies', PregnancyViewSet, basename='pregnancy')
router.register(r'births', BirthViewSet, basename='birth')
router.register(r'litters', LitterViewSet, basename='litter')
router.register(r'incubations', IncubationViewSet, basename='incubation')
router.register(r'vaccinations', VaccinationRecordViewSet, basename='vaccination')
router.register(r'semen-collections', SemenCollectionViewSet, basename='semen-collection')
router.register(r'weights', WeightRecordViewSet, basename='weight')
router.register(r'clinical/records', ClinicalRecordViewSet, basename='clinicalrecord')
router.register(r'health/records', OfflineHealthRecordViewSet, basename='healthrecord')  # Idempotency-Key: offline queue


router.register(r'cattle/animals', CattleAnimalViewSet, basename='cattle-animal')
router.register(r'cattle/batches', CattleBatchViewSet, basename='cattle-batch')
router.register(r'cattle/pastures', CattlePastureViewSet, basename='cattle-pasture')
router.register(r'cattle/grazings', CattleGrazingViewSet, basename='cattle-grazing')
router.register(r'cattle/feed', CattleFeedViewSet, basename='cattle-feed')
router.register(r'cattle/milk-totals', CattleMilkDailyTotalViewSet, basename='cattle-milk-total')
router.register(r'cattle/milk', CattleMilkViewSet, basename='cattle-milk')
router.register(r'cattle/trough-readings', CattleTroughReadingViewSet, basename='cattle-trough-reading')
router.register(r'cattle/feed-plans', CattleFeedPlanViewSet, basename='cattle-feed-plan')
router.register(r'cattle/managements', CattleManagementViewSet, basename='cattle-management')

urlpatterns = [
    path("milk-closings/", milk_closing_views.milk_closings, name="milk-closings"),
    path("milk-closings/<uuid:closing_id>/<slug:action>/", milk_closing_views.milk_closing_action, name="milk-closing-action"),
    path('cattle/dairy-feeding/', DairyFeedingView.as_view(), name='dairy-feeding'),
    path('cattle/dairy-feeding/cancel/', DairyFeedingCancellationView.as_view(), name='dairy-feeding-cancel'),
    path('cattle/dairy-worksheet/', DairyWorksheetView.as_view(), name='dairy-worksheet'),
    path('cattle/dairy-worksheet/<uuid:farm>/<uuid:key>/', DairyWorksheetReceiptView.as_view(), name='dairy-worksheet-receipt'),
    path("cattle/operations/occurrences/<uuid:pk>/mobile-resolve/", CattleOccurrenceMobileResolutionView.as_view(), name="cattle-occurrence-mobile-resolution"),
    path("cattle/operations/<str:kind>/<uuid:pk>/mobile/", CattleOperationMobileDetailView.as_view(), name="cattle-operation-mobile-detail"),
    path("cattle/operations/<str:kind>/", CattleOperationsView.as_view(), name="cattle-operations"),
    path('cattle/dairy-overview/', CattleDairyOverviewView.as_view(), name='cattle-dairy-overview'),
    path('cattle/dairy-reports/<str:tab>/', DairyReportView.as_view(), name='dairy-reports'),
    path('cattle/dairy-sales/', DairySalesView.as_view(), name='dairy-sales'),
    path('cattle/dairy-sales/<uuid:pk>/', DairySaleDetailView.as_view(), name='dairy-sale-detail'),
    path('cattle/daily-feeding/', CattleDailyFeedingView.as_view(), name='cattle-daily-feeding'),
    path('cattle/agenda/', CattleAgendaView.as_view(), name='cattle-agenda'),
    path('cattle/dairy-reproduction/<str:kind>/', DairyReproductionView.as_view(), name='dairy-reproduction'),
    path('cattle/dairy-reproduction/<str:kind>/<uuid:pk>/', DairyReproductionView.as_view(), name='dairy-reproduction-animal'),
    path('cattle/overview/', CattleOverviewView.as_view(), name='cattle-overview'),
    # Custom dashboard endpoint
    path('dashboard/reproduction/', ReproductionDashboardView.as_view(), name='reproduction_dashboard'),
    path('dashboard/reproduction/acknowledge-alert/', AcknowledgeOperationalAlertView.as_view(), name='acknowledge_operational_alert'),
    path('dashboard/species-summary/', SpeciesSummaryView.as_view(), name='species_summary'),
    
    # Phase-specific endpoints
    path('marras/', MarrasView.as_view(), name='marras'),
    path('matrizes/', MatrizesView.as_view(), name='matrizes'),
    path('gestacoes/', GestacoesView.as_view(), name='gestacoes'),
    path('maternidades/', MaternidadeView.as_view(), name='maternidades'),
    path('creches/', CrecheView.as_view(), name='creches'),
    path('crescimentos/', CrescimentoView.as_view(), name='crescimentos'),
    path('engordas/', EngordaView.as_view(), name='engordas'),
    path('semen-sales/', SemenSalesView.as_view(), name='semen-sales'),
    path('reprodutores/', ReprodutoresView.as_view(), name='reprodutores'),
    path('swine/phases/<str:phase>/<uuid:pk>/mobile/', SwinePhaseMobileDetailView.as_view(), name='swine-phase-mobile-detail'),
    
    # Manual re_path to allow optional trailing slashes for the main actions
    re_path(r'^batches/?$', AnimalBatchViewSet.as_view({'get': 'list', 'post': 'create'})),
    re_path(r'^batches/bulk_create_batches/?$', AnimalBatchViewSet.as_view({'post': 'bulk_create_batches'})),
    
    # Fallback to standard router URLs
    path('', include(router.urls)),
]
